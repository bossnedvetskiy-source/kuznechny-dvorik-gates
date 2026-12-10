<?php
declare(strict_types=1);

// Task access and separate release from a trusted server basis are disabled
// by default. No approval-writing, rate editing, payment or stock endpoint.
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
        'itemId'=>$t['item_id'],'operation'=>$t['operation'],'eligibleRole'=>$t['eligible_role'],'title'=>$t['title'],
        'drawingRevision'=>$t['drawing_revision'],'revision'=>(int)$t['revision'],
        'status'=>$t['status'],'active'=>(bool)$t['active'],'dueDate'=>$t['due_date'],
        'assigneeId'=>$t['assignee_id']===null?null:'surveyor:'.$t['assignee_id'],
        'lastReason'=>$t['last_reason'],'acceptedAt'=>$t['accepted_at'],
        'accrual'=>$accepted?['costGroup'=>match($t['operation']){'installation'=>'installation','sheathing'=>'processing',default=>'wages'},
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

// Read-only assignment directory. No usernames, credentials, wages or contacts.
// The task transition still checks the active role under a row lock.
function kd_v2_production_assignees(string $method): never {
    kd_surveyor_require_session('owner');
    if((kd_config()['kd_v2_production_enabled']??false)!==true)kd_surveyor_json(['error'=>'Производственный контур не подключён'],503);
    if($method!=='GET')kd_surveyor_json(['error'=>'Метод не поддерживается'],405);
    $roles=kd_v2_task_roles();
    $q=kd_db()->prepare('SELECT id,name,role FROM surveyor_users WHERE active=1 AND role IN (?,?,?,?,?) ORDER BY name,id LIMIT 501');
    $q->execute($roles);$rows=$q->fetchAll();
    if(count($rows)>500)kd_surveyor_json(['error'=>'Требуется страничная выдача'],409);
    $staff=array_map(static fn(array $r):array=>['id'=>'surveyor:'.(int)$r['id'],'name'=>(string)$r['name'],'role'=>(string)$r['role']],$rows);
    kd_surveyor_json(['assignees'=>$staff],200,['Cache-Control'=>'no-store, private']);
}

// The client can select only an order and the expected approved revisions.
// All task details come exclusively from the locked trusted server basis.
// This first contract does not support replacement of a previously issued scope.
function kd_v2_release_input(array $body): array {
    $keys=['orderId','configurationRevision','contractRevision'];
    if(array_diff(array_keys($body),$keys)||array_diff($keys,array_keys($body))||!kd_v2_task_id($body['orderId']??null))
        kd_v2_task_fail(400,'Проверьте заказ и версии');
    foreach(['configurationRevision','contractRevision'] as $k)
        if(!is_int($body[$k])||$body[$k]<1||$body[$k]>2147483647)kd_v2_task_fail(400,'Проверьте версии');
    return $body;
}
function kd_v2_release_rows(array $basis): array {
    if(!kd_v2_task_id($basis['signed_contract_ref'])||!kd_v2_task_id($basis['order_id'])||
        (int)$basis['configuration_revision']<1||(int)$basis['contract_revision']<1||
        trim($basis['order_number'])===''||trim($basis['approved_by'])===''||empty($basis['approved_at']))
        kd_v2_task_fail(409,'Нет подтверждённого основания');
    try{$ops=json_decode($basis['operations_json'],true,512,JSON_THROW_ON_ERROR);}
    catch(JsonException){kd_v2_task_fail(409,'Основание повреждено');}
    if(!is_array($ops)||!array_is_list($ops)||count($ops)<1||count($ops)>100)kd_v2_task_fail(409,'Проверьте состав работ');
    $rows=[];$seen=[];
    $fields=['itemId','operation','eligibleRole','title','drawingRevision','dependsOn','tariffRevision','amountKop'];
    foreach($ops as $op){
        if(!is_array($op)||array_diff(array_keys($op),$fields)||array_diff($fields,array_keys($op))||
            !kd_v2_task_id($op['itemId'])||!is_string($op['operation'])||!is_string($op['eligibleRole'])||
            !kd_v2_task_eligible(['operation'=>$op['operation'],'eligible_role'=>$op['eligibleRole']])||
            !is_string($op['title'])||trim($op['title'])===''||mb_strlen($op['title'])>180||
            !kd_v2_task_id($op['drawingRevision'])||
            (($op['amountKop']===null)!==($op['tariffRevision']===null))||
            ($op['amountKop']!==null&&(!is_int($op['amountKop'])||$op['amountKop']<0||$op['amountKop']>9007199254740991||!kd_v2_task_id($op['tariffRevision']))))
            kd_v2_task_fail(409,'Не подтверждён состав, чертёж или расценка');
        $key=json_encode([$op['itemId'],$op['operation']],JSON_THROW_ON_ERROR);
        if(isset($seen[$key]))kd_v2_task_fail(409,'Повтор операции');
        $dep=null;
        if($op['dependsOn']!==null){
            if(!is_string($op['dependsOn']))kd_v2_task_fail(409,'Проверьте порядок работ');
            $prev=json_encode([$op['itemId'],$op['dependsOn']],JSON_THROW_ON_ERROR);
            // Predecessor must be earlier and in this exact item: no cycles or guessed ordering.
            if(!isset($seen[$prev]))kd_v2_task_fail(409,'Проверьте порядок работ');
            $dep=$seen[$prev];
        }
        $id='task-'.hash('sha256',json_encode([$basis['order_id'],(int)$basis['configuration_revision'],(int)$basis['contract_revision'],$op['itemId'],$op['operation']],JSON_THROW_ON_ERROR));
        $seen[$key]=$id;
        $rows[$id]=['id'=>$id,'order_id'=>$basis['order_id'],'configuration_revision'=>(int)$basis['configuration_revision'],
            'contract_revision'=>(int)$basis['contract_revision'],'item_id'=>$op['itemId'],'operation'=>$op['operation'],
            'eligible_role'=>$op['eligibleRole'],'order_number'=>$basis['order_number'],'title'=>trim($op['title']),
            'drawing_revision'=>$op['drawingRevision'],'depends_on'=>$dep,'tariff_revision'=>$op['tariffRevision'],'amount_kop'=>$op['amountKop']];
    }
    return $rows;
}
function kd_v2_release_apply(PDO $db,array $session,array $body): array {
    if(($session['role']??null)!=='owner')kd_v2_task_fail(403,'Недостаточно прав');
    $input=kd_v2_release_input($body);
    $db->beginTransaction();
    try{
        $q=$db->prepare('SELECT * FROM kd_v2_release_basis WHERE order_id=? FOR UPDATE');
        $q->execute([$input['orderId']]);$basis=$q->fetch();
        if(!$basis)kd_v2_task_fail(409,'Нет подтверждённого договора и технических данных');
        if((int)$basis['configuration_revision']!==$input['configurationRevision']||(int)$basis['contract_revision']!==$input['contractRevision'])
            kd_v2_task_fail(409,'Версия заказа или договора изменилась');
        $rows=kd_v2_release_rows($basis);
        $q=$db->prepare('SELECT * FROM kd_v2_tasks WHERE order_id=? ORDER BY id FOR UPDATE');
        $q->execute([$input['orderId']]);$existing=$q->fetchAll();
        $replay=$basis['released_at']!==null;
        if($replay){
            if(count($existing)!==count($rows))kd_v2_task_fail(409,'Требуется сверка выпущенных заданий');
            foreach($existing as $t){
                $expected=$rows[$t['id']]??null;
                if(!$expected||!(bool)$t['active'])kd_v2_task_fail(409,'Требуется сверка выпущенных заданий');
                foreach($expected as $k=>$v){
                    $value=$t[$k];
                    if(is_int($v)&&$value!==null)$value=(int)$value;
                    if($value!==$v)kd_v2_task_fail(409,'Основание выпущенного задания изменилось');
                }
            }
        }else{
            // Never silently supersede accepted/working jobs or lose old financial history.
            if($existing)kd_v2_task_fail(409,'У заказа есть предыдущие задания: требуется сверка');
            $insert=$db->prepare('INSERT INTO kd_v2_tasks (id,order_id,configuration_revision,contract_revision,item_id,operation,eligible_role,order_number,title,drawing_revision,depends_on,tariff_revision,amount_kop) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)');
            foreach($rows as $row)$insert->execute(array_values($row));
            $db->prepare('UPDATE kd_v2_release_basis SET released_by=?,released_at=UTC_TIMESTAMP(6) WHERE order_id=?')->execute([kd_surveyor_principal_key($session),$input['orderId']]);
        }
        $result=['orderId'=>$input['orderId'],'configurationRevision'=>$input['configurationRevision'],'contractRevision'=>$input['contractRevision'],
            'taskIds'=>array_keys($rows),'replayed'=>$replay];
        $db->commit();return $result;
    }catch(Throwable $e){if($db->inTransaction())$db->rollBack();throw $e;}
}
function kd_v2_production_release(string $method): never {
    $session=kd_surveyor_require_session('owner');
    $config=kd_config();
    if(($config['kd_v2_production_enabled']??false)!==true||($config['kd_v2_release_enabled']??false)!==true)
        kd_surveyor_json(['error'=>'Выпуск заданий не подключён'],503);
    if($method!=='POST')kd_surveyor_json(['error'=>'Метод не поддерживается'],405);
    try{kd_surveyor_json(kd_v2_release_apply(kd_db(),$session,kd_json_body(8192)),200,['Cache-Control'=>'no-store, private']);}
    catch(KdV2TaskError $e){kd_surveyor_json(['error'=>$e->getMessage()],$e->status);}
}
