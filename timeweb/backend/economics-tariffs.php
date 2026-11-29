<?php
declare(strict_types=1);

// Disabled until explicit isolated DB migration and acceptance.
function kd_v2_tariff_payload(array $body): array
{
    if (array_diff(array_keys($body), ['expectedRevision','effectiveDate','source','entries'])) throw new InvalidArgumentException('Неизвестное поле');
    $expected=$body['expectedRevision']??null;
    $date=$body['effectiveDate']??null;
    $source=$body['source']??null;
    $entries=$body['entries']??null;
    if (!is_int($expected)||$expected<0||$expected>2147483646) throw new InvalidArgumentException('Неверная ревизия');
    if (!is_string($date)||!preg_match('/^([0-9]{4})-([0-9]{2})-([0-9]{2})$/D',$date,$d)||!checkdate((int)$d[2],(int)$d[3],(int)$d[1])) throw new InvalidArgumentException('Неверная дата');
    if (!is_string($source)||trim($source)===''||strlen($source)>200||!preg_match('//u',$source)) throw new InvalidArgumentException('Укажите источник');
    if (!is_array($entries)||!array_is_list($entries)||count($entries)>500) throw new InvalidArgumentException('Неверный список ставок');
    $clean=[];$seen=[];
    foreach ($entries as $e) {
        if (!is_array($e)||array_diff(array_keys($e),['code','group','unit','rateKop'])) throw new InvalidArgumentException('Неверная ставка');
        $code=$e['code']??null;$group=$e['group']??null;$unit=$e['unit']??null;$rate=$e['rateKop']??null;
        if (!is_string($code)||!preg_match('/^[a-zA-Z0-9_-]{1,80}$/D',$code)||isset($seen[$code])||
            !in_array($group,['materials','wages','processing','overhead','installation','delivery','other'],true)||
            !in_array($unit,['piece','metre','squareMetre','hour','job','kilometre','kg'],true)||
            !is_int($rate)||$rate<0||$rate>100000000000) throw new InvalidArgumentException('Неверная или повторная ставка');
        $seen[$code]=true;$clean[]=['code'=>$code,'group'=>$group,'unit'=>$unit,'rateKop'=>$rate];
    }
    return ['expectedRevision'=>$expected,'effectiveDate'=>$date,'source'=>trim($source),'entries'=>$clean];
}
function kd_v2_owner_tariffs(string $method): never
{
    $session=kd_surveyor_require_session('owner');
    if ((kd_config()['kd_v2_owner_tariffs_enabled']??false)!==true) kd_surveyor_json(['error'=>'Справочник пока не подключён'],503);
    if (!in_array($method,['GET','POST'],true)) kd_surveyor_json(['error'=>'Метод не поддерживается'],405);
    $db=kd_db();
    $latest=$db->query('SELECT revision,effective_date,source_label,entries_json,created_at FROM kd_v2_owner_tariff_revisions ORDER BY revision DESC LIMIT 1')->fetch();
    $revision=$latest?(int)$latest['revision']:0;
    if ($method==='GET') {
        $book=$latest?['version'=>1,'status'=>'draft','revision'=>$revision,'effectiveDate'=>$latest['effective_date'],'source'=>$latest['source_label'],'entries'=>json_decode($latest['entries_json'],true,512,JSON_THROW_ON_ERROR),'createdAt'=>$latest['created_at']]:null;
        kd_surveyor_json(['book'=>$book,'revision'=>$revision],200,['Cache-Control'=>'no-store, private']);
    }
    try {$data=kd_v2_tariff_payload(kd_json_body(131072));}
    catch(InvalidArgumentException $e){kd_surveyor_json(['error'=>$e->getMessage()],400);}
    if ($data['expectedRevision']!==$revision) kd_surveyor_json(['error'=>'Справочник изменился. Обновите данные','revision'=>$revision],409);
    try {
        $stmt=$db->prepare('INSERT INTO kd_v2_owner_tariff_revisions (revision,previous_revision,effective_date,source_label,entries_json,created_by,created_at) VALUES (?,?,?,?,?,?,UTC_TIMESTAMP())');
        $stmt->execute([$revision+1,$revision,$data['effectiveDate'],$data['source'],json_encode($data['entries'],JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE),kd_surveyor_principal_key($session)]);
    } catch(PDOException $e) {
        if ((string)$e->getCode()==='23000') kd_surveyor_json(['error'=>'Справочник изменился. Обновите данные'],409);
        throw $e;
    }
    kd_surveyor_json(['revision'=>$revision+1,'status'=>'draft'],201,['Cache-Control'=>'no-store, private']);
}
