<?php
declare(strict_types=1);

// No release, rate editing, payment or stock-writing endpoint. Explicitly
// disabled by default until the isolated environment and trusted release exist.
final class KdV2TaskError extends RuntimeException {
    public function __construct(public readonly int $status,string $message) {parent::__construct($message);}
}
function kd_v2_task_fail(int $status,string $message): never {throw new KdV2TaskError($status,$message);}
function kd_v2_task_id(mixed $v): bool {
    return is_string($v)&&preg_match('/^[A-Za-z0-9:_-]{1,80}$/D',$v)===1;
}
function kd_v2_task_roles(): array {return ['welder','master','painter','sheather','contractor'];}
function kd_v2_task_eligible(array $t): bool {
    $roles=['fabrication'=>['welder','master'],'painting'=>['painter'],'sheathing'=>['sheather'],'installation'=>['contractor']];
    return in_array($t['eligible_role']??null,$roles[$t['operation']??'']??[],true);
}
function kd_v2_task_own(array $t,array $session): bool {
    return ($session['principal_type']??null)==='surveyor' &&
        ($session['role']??null)===($t['eligible_role']??null) &&
        $t['assignee_id']!==null && (int)$t['assignee_id']===(int)$session['principal_id'];
}
function kd_v2_task_visible(array $t,array $session): bool {
    return kd_v2_task_eligible($t)&&(($session['role']??null)==='owner'||kd_v2_task_own($t,$session));
}
function kd_v2_task_view(array $t,array $session): array {
    if(!kd_v2_task_visible($t,$session))kd_v2_task_fail(404,'Задание недоступно');
    $accepted=$t['status']==='accepted'&&$t['accepted_at']!==null;
    $money=$accepted&&$t['amount_kop']!==null?(int)$t['amount_kop']:null;
    // Explicit projection; never return the source order, raw drawing or private costs.
    return ['id'=>$t['id'],'orderId'=>$t['order_id'],'orderNumber'=>$t['order_number'],
        'configurationRevision'=>(int)$t['configuration_revision'],'contractRevision'=>(int)$t['contract_revision'],
        'itemId'=>$t['item_id'],'operation'=>$t['operation'],'title'=>$t['title'],
        'drawingRevision'=>$t['drawing_revision'],'revision'=>(int)$t['revision'],
        'status'=>$t['status'],'active'=>(bool)$t['active'],'dueDate'=>$t['due_date'],
        'assigneeId'=>$t['assignee_id']===null?null:'surveyor:'.$t['assignee_id'],
        'lastReason'=>$t['last_reason'],'acceptedAt'=>$t['accepted_at'],
        'accrual'=>$accepted?['costGroup'=>$t['operation']==='installation'?'installation':'wages',
            'amountKop'=>$money,'tariffRevision'=>$money===null?null:$t['tariff_revision'],
            'status'=>$money===null?'awaitingRate':'accrued']:null];
}
function kd_v2_task_input(array $body): array {
    $action=$body['action']??null;
    $extra=match($action){'assign'=>['assigneeId','dueDate'],'return','block'=>['reason'],default=>[]};
    $keys=array_merge(['taskId','requestId','expectedRevision','action'],$extra);
    if(array_diff(array_keys($body),$keys)||array_diff($keys,array_keys($body))||
        !kd_v2_task_id($body['taskId']??null)||!kd_v2_task_id($body['requestId']??null)||
        !is_int($body['expectedRevision']??null)||$body['expectedRevision']<0||$body['expectedRevision']>2147483646||
        !in_array($action,['assign','start','complete','accept','return','block','resume'],true))kd_v2_task_fail(400,'Проверьте действие');
    $clean=['taskId'=>$body['taskId'],'requestId'=>$body['requestId'],'expectedRevision'=>$body['expectedRevision'],'action'=>$action];
    if($action==='assign'){
        $id=$body['assigneeId'];$date=$body['dueDate'];
        if(!is_string($id)||!preg_match('/^surveyor:([1-9][0-9]{0,9})$/D',$id,$m)||(int)$m[1]>4294967295||
            ($date!==null&&(!is_string($date)||!preg_match('/^(\d{4})-(\d{2})-(\d{2})$/D',$date,$d)||!checkdate((int)$d[2],(int)$d[3],(int)$d[1]))))kd_v2_task_fail(400,'Проверьте исполнителя и срок');
        $clean['assigneeId']=(int)$m[1];$clean['dueDate']=$date;
    }
    if(in_array($action,['return','block'],true)){
        $reason=$body['reason'];
        if(!is_string($reason)||trim($reason)===''||mb_strlen($reason)>250)kd_v2_task_fail(400,'Укажите причину');
        $clean['reason']=trim($reason);
    }
    return $clean;
}
function kd_v2_task_ready(PDO $db,array $t): bool {
    if($t['depends_on']===null)return true;
    $q=$db->prepare('SELECT active,status FROM kd_v2_tasks WHERE id=? AND order_id=? AND configuration_revision=? AND contract_revision=? AND item_id=? FOR UPDATE');
    $q->execute([$t['depends_on'],$t['order_id'],$t['configuration_revision'],$t['contract_revision'],$t['item_id']]);
    $dep=$q->fetch();
    return $dep&&(bool)$dep['active']&&$dep['status']==='accepted';
}
function kd_v2_task_action(PDO $db,array $session,array $body): array {
    $input=kd_v2_task_input($body);
    $hash=hash('sha256',json_encode($input,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE));
    $principal=kd_surveyor_principal_key($session);
    $owner=$session['role']==='owner';
    $db->beginTransaction();
    try{
        $q=$db->prepare('SELECT * FROM kd_v2_tasks WHERE id=? FOR UPDATE');
        $q->execute([$input['taskId']]);$t=$q->fetch();
        if(!$t||!kd_v2_task_visible($t,$session))kd_v2_task_fail(404,'Задание недоступно');
        if(!(bool)$t['active'])kd_v2_task_fail(409,'Версия задания больше не действует');
        $event=$db->prepare('SELECT actor_key,actor_role,payload_hash,result_revision FROM kd_v2_task_events WHERE task_id=? AND request_id=?');
        $event->execute([$t['id'],$input['requestId']]);$prev=$event->fetch();
        if($prev){
            if($prev['actor_key']!==$principal||$prev['actor_role']!==$session['role']||!hash_equals($prev['payload_hash'],$hash))kd_v2_task_fail(409,'Идентификатор действия уже использован');
            $result=['task'=>kd_v2_task_view($t,$session),'appliedRevision'=>(int)$prev['result_revision'],'replayed'=>true];
            $db->commit();return $result;
        }
        if((int)$t['revision']!==$input['expectedRevision'])kd_v2_task_fail(409,'Задание изменилось. Обновите данные');
        $action=$input['action'];$status=$t['status'];
        if(in_array($action,['assign','accept','return'],true)&&!$owner)kd_v2_task_fail(403,'Недостаточно прав');
        if($action==='assign'){
            if(!in_array($status,['waiting','assigned'],true))kd_v2_task_fail(409,'Назначение недоступно');
            $staff=$db->prepare('SELECT role,active FROM surveyor_users WHERE id=? FOR UPDATE');
            $staff->execute([$input['assigneeId']]);$person=$staff->fetch();
            if(!$person||!(bool)$person['active']||$person['role']!==$t['eligible_role'])kd_v2_task_fail(400,'Исполнитель недоступен для этой работы');
            $t['assignee_id']=$input['assigneeId'];$t['due_date']=$input['dueDate'];$t['status']='assigned';
        }else{
            $transitions=['start'=>['assigned','working'],'complete'=>['working','completed'],'accept'=>['completed','accepted'],
                'return'=>['completed','assigned'],'block'=>['working','blocked'],'resume'=>['blocked','working']];
            [$from,$to]=$transitions[$action];
            if($status!==$from||$t['assignee_id']===null)kd_v2_task_fail(409,'Переход недоступен');
            if(in_array($action,['start','complete','accept','resume'],true)&&!kd_v2_task_ready($db,$t))kd_v2_task_fail(409,'Предыдущая работа не принята');
            $t['status']=$to;
            if(in_array($action,['block','return'],true))$t['last_reason']=$input['reason'];
            if(in_array($action,['resume','accept'],true))$t['last_reason']=null;
            if($action==='accept'){
                if($t['accepted_at']!==null||(($t['amount_kop']===null)!==($t['tariff_revision']===null))||
                    ($t['amount_kop']!==null&&(!kd_v2_task_id($t['tariff_revision'])||(int)$t['amount_kop']<0||(int)$t['amount_kop']>9007199254740991)))
                    kd_v2_task_fail(409,'Проверьте снимок начисления');
                // A single accepted row is the immutable accrual source; no duplicate ledger.
                $t['accepted_at']=$db->query("SELECT DATE_FORMAT(UTC_TIMESTAMP(6),'%Y-%m-%d %H:%i:%s.%f')")->fetchColumn();
            }
        }
        $next=(int)$t['revision']+1;
        $update=$db->prepare('UPDATE kd_v2_tasks SET revision=?,status=?,assignee_id=?,due_date=?,last_reason=?,accepted_at=? WHERE id=?');
        $update->execute([$next,$t['status'],$t['assignee_id'],$t['due_date'],$t['last_reason'],$t['accepted_at'],$t['id']]);
        $db->prepare('INSERT INTO kd_v2_task_events (task_id,request_id,actor_key,actor_role,payload_hash,action,result_revision,detail_json,created_at) VALUES (?,?,?,?,?,?,?,?,UTC_TIMESTAMP(6))')
            ->execute([$t['id'],$input['requestId'],$principal,$session['role'],$hash,$action,$next,json_encode($input,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE)]);
        $t['revision']=$next;
        $result=['task'=>kd_v2_task_view($t,$session),'appliedRevision'=>$next,'replayed'=>false];
        $db->commit();return $result;
    }catch(Throwable $e){if($db->inTransaction())$db->rollBack();throw $e;}
}
function kd_v2_production_tasks(string $method): never {
    $session=kd_surveyor_require_session();
    if(!in_array($session['role'],array_merge(['owner'],kd_v2_task_roles()),true))kd_surveyor_json(['error'=>'Недостаточно прав'],403);
    if((kd_config()['kd_v2_production_enabled']??false)!==true)kd_surveyor_json(['error'=>'Производственный контур не подключён'],503);
    if(!in_array($method,['GET','POST'],true))kd_surveyor_json(['error'=>'Метод не поддерживается'],405);
    $db=kd_db();
    try{
        if($method==='POST')kd_surveyor_json(kd_v2_task_action($db,$session,kd_json_body(8192)),200,['Cache-Control'=>'no-store, private']);
        if($session['role']==='owner')$q=$db->query('SELECT * FROM kd_v2_tasks ORDER BY id LIMIT 501');
        else{
            $q=$db->prepare('SELECT * FROM kd_v2_tasks WHERE assignee_id=? AND eligible_role=? ORDER BY id LIMIT 501');
            $q->execute([(int)$session['principal_id'],$session['role']]);
        }
        $rows=$q->fetchAll();
        if(count($rows)>500)kd_v2_task_fail(409,'Требуется страничная выдача');
        $tasks=[];foreach($rows as $t)if(kd_v2_task_visible($t,$session))$tasks[]=kd_v2_task_view($t,$session);
        kd_surveyor_json(['tasks'=>$tasks,'canReleaseProduction'=>false],200,['Cache-Control'=>'no-store, private']);
    }catch(KdV2TaskError $e){kd_surveyor_json(['error'=>$e->getMessage()],$e->status);}
}
