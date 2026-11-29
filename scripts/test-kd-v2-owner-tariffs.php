<?php
declare(strict_types=1);
require __DIR__.'/../timeweb/backend/economics-tariffs.php';
function check(bool $ok,string $label):void {if(!$ok)throw new RuntimeException($label);}
$entry=['code'=>'synthetic_pipe','group'=>'materials','unit'=>'metre','rateKop'=>0];
$payload=['expectedRevision'=>0,'effectiveDate'=>'2026-11-29','source'=>'synthetic-test','entries'=>[$entry]];
check(kd_v2_tariff_payload($payload)===$payload,'zero must remain explicit');
$bad=[
 array_replace($payload,['expectedRevision'=>'0']),
 array_replace($payload,['effectiveDate'=>'2026-02-30']),
 array_replace($payload,['entries'=>[$entry,$entry]]),
 array_replace($payload,['entries'=>[array_replace($entry,['rateKop'=>-1])]]),
 array_replace($payload,['entries'=>[array_replace($entry,['rateKop'=>1.1])]]),
 array_replace($payload,['entries'=>[array_replace($entry,['unit'=>'unknown'])]]),
 array_replace($payload,['entries'=>[array_replace($entry,['rateKop'=>null])]]),
 array_replace($payload,['source'=>'']),
 array_replace($payload,['unexpected'=>true])
];
foreach($bad as $i=>$b){$rejected=false;try{kd_v2_tariff_payload($b);}catch(InvalidArgumentException $e){$rejected=true;}check($rejected,'invalid payload '.$i);}
// Stub proves endpoint calls role guard before configuration/storage.
function kd_surveyor_require_session(?string $role=null):array {check($role==='owner','owner role required');throw new RuntimeException('guard sentinel');}
$guard=false;try{kd_v2_owner_tariffs('GET');}catch(RuntimeException $e){$guard=$e->getMessage()==='guard sentinel';}
check($guard,'role guard before config or storage');
echo "Owner tariff validation: OK\n";
