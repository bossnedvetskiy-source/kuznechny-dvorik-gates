<?php
declare(strict_types=1);

$dist = $argv[1] ?? (__DIR__ . '/../timeweb-dist');
$dist = rtrim($dist, '/');
require $dist . '/backend/bootstrap.php';
require $dist . '/backend/excel-quote-validation.php';

$defaults = kd_defaults();
$prices = $defaults['gateCalcPrices'] ?? [];
$models = $defaults['gateCalcModels']['models'] ?? [];
if (!is_array($models) || count($models) !== 38) {
    fwrite(STDERR, 'Ожидалось 38 активных PHP-моделей ворот, получено ' . (is_array($models) ? count($models) : 0) . "\n");
    exit(1);
}

$failures = 0;
$checkedStandards = 0;
foreach ($models as $article => $model) {
    $standard = is_array($model['standard'] ?? null) ? $model['standard'] : [];
    if (!$standard) continue;
    $expected = (int)round((float)($standard['total_round100'] ?? 0));
    $actual = kd_gate_calculate_product(
        (string)$article,
        (float)($standard['gate_width_m'] ?? 3.4),
        (float)($standard['gate_height_m'] ?? 1.8),
        (float)($standard['wicket_width_m'] ?? 1.0),
        (float)($standard['wicket_height_m'] ?? 1.8),
        $prices
    );
    $checkedStandards++;
    if ($actual !== $expected) {
        $failures++;
        fwrite(STDERR, "STANDARD PHP FAIL {$article}: expected {$expected}, got {$actual}\n");
    }
}

$cases = [
    ['6',3.4,1.8,1.0,1.8,56600],
    ['6',3.8,1.8,1.0,1.8,61300],
    ['6',3.4,2.0,1.0,2.0,59300],
    ['6',3.4,1.8,1.1,1.8,56900],
    ['6',4.0,2.0,1.1,2.0,65400],
    ['17С',3.4,1.8,1.0,1.8,90000],
    ['17С',3.8,1.8,1.0,1.8,96700],
    ['17С',3.4,2.0,1.0,2.0,93900],
    ['17С',3.4,1.8,1.1,1.8,90300],
    ['17С',4.0,2.0,1.1,2.0,102800],
    ['38',3.4,1.8,1.0,1.8,76500],
    ['38',3.8,1.8,1.0,1.8,82600],
    ['38',3.4,2.0,1.0,2.0,80800],
    ['38',3.4,1.8,1.1,1.8,76700],
    ['38',4.0,2.0,1.1,2.0,88500],
    ['9-3',3.8,1.8,0.9,1.8,109400],
];
foreach ($cases as [$article,$gateWidth,$gateHeight,$wicketWidth,$wicketHeight,$expected]) {
    $actual = kd_gate_calculate_product($article,$gateWidth,$gateHeight,$wicketWidth,$wicketHeight,$prices);
    if ($actual !== $expected) {
        $failures++;
        fwrite(STDERR, "CONTROL PHP FAIL {$article}: expected {$expected}, got {$actual}\n");
    }
}

$rejected = false;
try { kd_gate_calculate_product('39',3.4,1.8,1.0,1.8,$prices); }
catch (Throwable) { $rejected = true; }
if (!$rejected) {
    $failures++;
    fwrite(STDERR, "EXCLUDED PHP FAIL: Арт.39 всё ещё рассчитывается\n");
}

$serverStandards = kd_gate_standard_prices(kd_gate_normalize_price_inputs($prices, true));
try {
    $validated = kd_gate_validate_excel_payload(['prices'=>$prices, 'standardPrices'=>$serverStandards]);
    if (count($validated['standardPrices'] ?? []) !== 38 || (int)($validated['standardPrices']['6'] ?? 0) !== 56600) {
        $failures++;
        fwrite(STDERR, "EXCEL PHP FAIL: сервер не пересчитал все стандартные цены\n");
    }
} catch (Throwable $e) {
    $failures++;
    fwrite(STDERR, 'EXCEL PHP FAIL: ' . $e->getMessage() . "\n");
}

$missingRejected = false;
try {
    $missing = $prices;
    unset($missing[array_key_first($missing)]);
    kd_gate_validate_excel_payload(['prices'=>$missing, 'standardPrices'=>$serverStandards]);
} catch (Throwable) {
    $missingRejected = true;
}
if (!$missingRejected) {
    $failures++;
    fwrite(STDERR, "EXCEL PHP FAIL: неполный набор входных цен был принят\n");
}

$missingStandardsRejected = false;
try {
    $incompleteStandards = $serverStandards;
    unset($incompleteStandards[array_key_first($incompleteStandards)]);
    kd_gate_validate_excel_payload(['prices'=>$prices, 'standardPrices'=>$incompleteStandards]);
} catch (Throwable) {
    $missingStandardsRejected = true;
}
if (!$missingStandardsRejected) {
    $failures++;
    fwrite(STDERR, "EXCEL PHP FAIL: неполная проверка 38 моделей была принята\n");
}

$mismatchRejected = false;
try {
    $wrongStandards = $serverStandards;
    $wrongStandards['6'] = 1;
    kd_gate_validate_excel_payload(['prices'=>$prices, 'standardPrices'=>$wrongStandards]);
} catch (Throwable) {
    $mismatchRejected = true;
}
if (!$mismatchRejected) {
    $failures++;
    fwrite(STDERR, "EXCEL PHP FAIL: подменённая стандартная цена была принята\n");
}


require_once $dist . '/backend/surveyor.php';
$catalog=$defaults['prices'] ?? null;
if (!is_array($catalog) || count($catalog['catalog']??[])!==38) {
    // The test's independent catalog uses only the active model identities.
    $catalog=['catalog'=>array_map(static fn($a)=>['art'=>'Арт.'.$a],array_keys($models)),'catalogInstallation'=>8000,'catalogPosts'=>25000];
}
$catalog['catalogInstallation']=8000;
$catalog['catalogPosts']=25000;
$staffChecked=0;
foreach ($models as $article=>$model) {
    $request=['article'=>'Арт.'.$article,'gateWidthMm'=>3800,'gateHeightMm'=>2000,'wicketWidthMm'=>1100,'wicketHeightMm'=>2000,'installation'=>true,'posts'=>true,'total'=>1,'privateCost'=>1];
    $reply=kd_surveyor_art_quote_data($request,$catalog,$prices);
    $expected=kd_gate_calculate_product((string)$article,3.8,2,1.1,2,$prices);
    if ($reply['prices']!==['product'=>$expected,'installation'=>8000,'posts'=>25000,'total'=>$expected+33000] || $reply['deliveryPending']!==true || isset($reply['configuration']['privateCost'])) throw new RuntimeException('Staff quote mismatch: '.$article);
    $staffChecked++;
}
$request=['article'=>'Арт.6','gateWidthMm'=>3800,'gateHeightMm'=>1800,'wicketWidthMm'=>1000,'wicketHeightMm'=>1800,'installation'=>false,'posts'=>false];
$reply=kd_surveyor_art_quote_data($request,$catalog,$prices);
if ($reply['prices']['total']!==61300) throw new RuntimeException('Staff quote known control failed');
foreach ([['gateWidthMm'=>799],['gateWidthMm'=>'3800'],['article'=>'Арт.39'],['posts'=>1]] as $invalid) {
    $rejected=false;
    try { kd_surveyor_art_quote_data(array_replace($request,$invalid),$catalog,$prices); }
    catch (InvalidArgumentException) { $rejected=true; }
    if (!$rejected) throw new RuntimeException('Invalid staff quote accepted');
}
fwrite(STDOUT,"Staff quote: {$staffChecked} custom models + known control + 4 invalid requests passed\n");


$stored=['version'=>2,'prices'=>$prices,'standardPrices'=>$serverStandards,'meta'=>['importedAt'=>'2026-11-20T00:00:00+00:00']];
$items=['items'=>[
 ['id'=>'art-1','kind'=>'artGates','draft'=>['article'=>'Арт.6','dimensions'=>['gateWidthMm'=>3800,'gateHeightMm'=>1800,'wicketWidthMm'=>1000,'wicketHeightMm'=>1800],'options'=>['installation'=>true,'posts'=>true]],'total'=>1],
 ['id'=>'fence-1','kind'=>'pickets','draft'=>[],'total'=>1]
]];
$services=['catalogInstallation'=>8000,'catalogPosts'=>25000];
$result=kd_surveyor_estimate_readonly_data($items,$catalog,$stored,$services);
if ($result['rows'][0]['quote']['prices']['total']!==94300 || $result['rows'][0]['status']!=='calculated' || $result['rows'][1]['reason']!=='pricing_not_connected' || $result['totalRub']!==null || $result['canIssue'] || $result['canReleaseProduction']) throw new RuntimeException('Estimate pricing boundary failed');
if (kd_surveyor_estimate_readonly_data($items,$catalog,$stored,[])['rows'][0]['reason']!=='service_rate_missing') throw new RuntimeException('Missing service fallback accepted');
foreach (['missing','null','wrong-standard','no-date','wrong-version'] as $case) {
    $bad=$stored;
    if ($case==='missing') unset($bad['prices'][array_key_first($prices)]);
    if ($case==='null') $bad['prices'][array_key_first($prices)]=['value'=>null];
    if ($case==='wrong-standard') $bad['standardPrices']['6']=1;
    if ($case==='no-date') unset($bad['meta']);
    if ($case==='wrong-version') $bad['version']=1;
    $reply=kd_surveyor_estimate_readonly_data($items,$catalog,$bad,$services);
    if ($reply['rows'][0]['reason']!=='excel_not_verified'||$reply['rows'][0]['quote']!==null)throw new RuntimeException('Invalid Excel source accepted: '.$case);
}
$duplicate=$items;$duplicate['items'][]=$items['items'][0];$rejected=false;
try {kd_surveyor_estimate_readonly_data($duplicate,$catalog,$stored,$services);}catch(InvalidArgumentException){$rejected=true;}
if (!$rejected)throw new RuntimeException('Duplicate estimate item accepted');
fwrite(STDOUT,"Estimate source: verified import, explicit services, 5 rejected imports, missing provider and duplicate rejection passed\n");

// Exercise the strict estimate transport, not the legacy fallback quote.
// Standard totals are stored Excel references; custom cases are parity checks
// against the existing calculation core, not independent Excel evidence.
$strictMatrix = 0;
$strictRevision = null;
foreach ([
    'standard'=>[],
    'gate-width'=>['gateWidthMm'=>3800],
    'gate-height'=>['gateHeightMm'=>2000],
    'wicket-width'=>['wicketWidthMm'=>1100],
    'wicket-height'=>['wicketHeightMm'=>2000],
    'combined'=>['gateWidthMm'=>4000,'gateHeightMm'=>2000,'wicketWidthMm'=>1100,'wicketHeightMm'=>2000]
] as $variant=>$patch) {
    $matrixItems = [];
    $matrixExpected = [];
    foreach ($models as $article=>$model) {
        $s=$model['standard']??null;
        if (!is_array($s)) throw new RuntimeException('Missing Excel standard: '.$article);
        $dimensions=[
            'gateWidthMm'=>(int)round(1000*(float)$s['gate_width_m']),
            'gateHeightMm'=>(int)round(1000*(float)$s['gate_height_m']),
            'wicketWidthMm'=>(int)round(1000*(float)$s['wicket_width_m']),
            'wicketHeightMm'=>(int)round(1000*(float)$s['wicket_height_m'])
        ];
        foreach ($patch as $field=>$value) {
            // Ensure each targeted dimension actually changes from standard.
            $dimensions[$field]=$dimensions[$field]===$value?$value+100:$value;
        }
        $id='matrix-'.count($matrixItems);
        $options=['installation'=>false,'posts'=>false];
        $matrixItems[]=['id'=>$id,'kind'=>'artGates','draft'=>['article'=>'Арт.'.$article,'dimensions'=>$dimensions,'options'=>$options]];
        $expected=$variant==='standard'?(int)$s['total_round100']:kd_gate_calculate_product(
            (string)$article,$dimensions['gateWidthMm']/1000,$dimensions['gateHeightMm']/1000,
            $dimensions['wicketWidthMm']/1000,$dimensions['wicketHeightMm']/1000,$prices
        );
        $matrixExpected[$id]=['article'=>'Арт.'.$article,'configuration'=>array_merge($dimensions,$options),'price'=>$expected];
    }
    $matrixReply=kd_surveyor_estimate_readonly_data(['items'=>$matrixItems],$catalog,$stored,[]);
    if (count($matrixReply['rows'])!==38||$matrixReply['totalRub']!==null||$matrixReply['deliveryPending']!==true||$matrixReply['canIssue']!==false||$matrixReply['canReleaseProduction']!==false)
        throw new RuntimeException('Strict matrix estimate boundary: '.$variant);
    foreach ($matrixReply['rows'] as $row) {
        $e=$matrixExpected[$row['id']]??null;
        $q=$row['quote']??null;
        if (!$e||$row['kind']!=='artGates'||$row['status']!=='calculated'||$row['reason']!==null||
            $row['importedAt']!==$stored['meta']['importedAt']||$q['article']!==$e['article']||
            $q['configuration']!==$e['configuration']||
            $q['prices']!==['product'=>$e['price'],'installation'=>0,'posts'=>0,'total'=>$e['price']]||
            $q['deliveryPending']!==true||!preg_match('/^[a-f0-9]{64}$/D',$q['tariffRevision']))
            throw new RuntimeException('Strict matrix quote mismatch: '.$variant.' '.$row['id']);
        $strictRevision??=$q['tariffRevision'];
        if ($q['tariffRevision']!==$strictRevision) throw new RuntimeException('Tariff revision changed with dimensions');
        unset($matrixExpected[$row['id']]);
        $strictMatrix++;
    }
    if ($matrixExpected) throw new RuntimeException('Strict matrix missing rows');
}
if ($strictMatrix!==228) throw new RuntimeException('Strict matrix coverage mismatch');
fwrite(STDOUT,"Strict estimate: {$strictMatrix} standard and independent-dimension/combined parity checks across 38 models\n");


// A forged-frame marker must never fall back to the finished-gate formula,
// even if an old caller supplies a full-gate configuration and valid prices.
foreach ([
    ['version'=>1,'product'=>'set','paint'=>false,'hardware'=>[]],
    ['version'=>1,'product'=>'gate','paint'=>true,'hardware'=>['gateHinges'=>'installed']],
    ['version'=>1,'product'=>'wicket','paint'=>false,'hardware'=>['lock'=>'loose']],
    null, false, ['version'=>2]
] as $marker) {
    $mixed=$items;
    $frame=$items['items'][0];
    $frame['id']='forged-1';
    $frame['draft']['forgedFrame']=$marker;
    $mixed['items'][]=$frame;
    $guarded=kd_surveyor_estimate_readonly_data($mixed,$catalog,$stored,$services);
    $line=$guarded['rows'][2];
    if ($line['id']!=='forged-1'||$line['status']!=='unavailable'||$line['reason']!=='configuration_not_priced'||$line['quote']!==null
        ||$guarded['rows'][0]['quote']['prices']['total']!==94300||$guarded['totalRub']!==null||$guarded['canIssue']||$guarded['canReleaseProduction'])
        throw new RuntimeException('Forged frame accepted by finished gate pricing');
}
fwrite(STDOUT,"Forged frame pricing guard: 6 marker variants and unchanged legacy quote passed\n");

// Direct requests may bypass the editor. Reject selected or malformed markers
// even when all Excel inputs and dimensions are otherwise valid.
$extraCases=[
    ['fill'=>'sheet'],['fill'=>'open'],['fill'=>'other'],['fill'=>null],['fill'=>'unknown'],
    ['sheetSpec'=>[]],['sheetSpec'=>null],
    ['paintSpec'=>['mode'=>'none']],['paintSpec'=>['mode'=>'lacquer','color'=>'Чёрный']],['paintSpec'=>null],
    ['hardwareSpec'=>'standard'],['hardwareSpec'=>false],['hardwareSpec'=>null]
];
foreach ($extraCases as $index=>$extra) {
    $mixed=$items;
    $line=$items['items'][0];$line['id']='extra-'.$index;
    $line['draft']=array_merge($line['draft'],$extra);
    $mixed['items'][]=$line;
    $reply=kd_surveyor_estimate_readonly_data($mixed,$catalog,$stored,$services);
    if ($reply['rows'][2]['status']!=='unavailable'||$reply['rows'][2]['reason']!=='configuration_not_priced'||$reply['rows'][2]['quote']!==null||
        $reply['rows'][0]['quote']['prices']['total']!==94300||$reply['totalRub']!==null||$reply['canIssue']||$reply['canReleaseProduction'])
        throw new RuntimeException('Unsupported configuration was priced: '.$index);
}
fwrite(STDOUT,"Article configuration guard: ".count($extraCases)." direct requests blocked\n");

$standardKit=['fill'=>'sheet','sheetSpec'=>['material'=>'profileSheet','profile'=>'С10','thicknessMm'=>0.5,'color'=>'шоколад'],'paintSpec'=>['mode'=>'lacquer','color'=>'чёрный'],'hardwareSpec'=>'standard'];
foreach ([[],['gateWidthMm'=>3400],['gateHeightMm'=>2000],['wicketWidthMm'=>1100],['wicketHeightMm'=>2000]] as $patch) {
    $line=$items['items'][0];
    $line['draft']['dimensions']=array_replace($line['draft']['dimensions'],$patch);
    $dimensionOnly=kd_surveyor_estimate_readonly_data(['items'=>[$line]],$catalog,$stored,$services)['rows'][0];
    $line['draft']=array_merge($line['draft'],$standardKit);
    $actual=kd_surveyor_estimate_readonly_data(['items'=>[$line]],$catalog,$stored,$services)['rows'][0];
    if($actual['status']!=='calculated'||$actual['quote']['prices']!==$dimensionOnly['quote']['prices']||$actual['pricingBasis']!==['policy'=>'art6-standard-v1',...$standardKit])throw new RuntimeException('Standard Art.6 selected kit changed the Excel price');
    $line['draft']['patternPosition']='center-v1';
    $center=kd_surveyor_estimate_readonly_data(['items'=>[$line]],$catalog,$stored,$services);
    if($center['rows'][0]['status']!=='calculated'||$center['rows'][0]['quote']['prices']!==$actual['quote']['prices']||$center['rows'][0]['pricingBasis']!==[...$actual['pricingBasis'],'patternPosition'=>'center-v1']||$center['totalRub']!==null||$center['canIssue']!==false||$center['canReleaseProduction']!==false)throw new RuntimeException('Centered Art.6 price or release boundary changed');
}
foreach ([
 ['article'=>'Арт.18'],['fill'=>'open'],['hardwareSpec'=>null],
 ['paintSpec'=>['mode'=>'paint']],['paintSpec'=>['mode'=>'lacquer','color'=>'RAL 9999']],
 ['sheetSpec'=>array_replace($standardKit['sheetSpec'],['profile'=>'С20'])],
 ['sheetSpec'=>array_replace($standardKit['sheetSpec'],['thicknessMm'=>0.4])],
 ['sheetSpec'=>array_replace($standardKit['sheetSpec'],['thicknessMm'=>'0.5'])],
 ['sheetSpec'=>array_replace($standardKit['sheetSpec'],['coating'=>'unknown'])],
 ['sheetSpec'=>array_replace($standardKit['sheetSpec'],['color'=>'неизвестный'])]
] as $patch) {
    $line=$items['items'][0];$line['draft']=array_replace($line['draft'],$standardKit,$patch);
    $actual=kd_surveyor_estimate_readonly_data(['items'=>[$line]],$catalog,$stored,$services)['rows'][0];
    if($actual['status']!=='unavailable'||$actual['reason']!=='configuration_not_priced'||$actual['quote']!==null)throw new RuntimeException('Nonstandard kit accepted');
}
fwrite(STDOUT,"Art.6 standard kit: 5 unchanged dimensional prices, 10 incompatible configurations denied\n");

// Centered Art.6 requires the exact kit; other or malformed configurations
// stay blocked. Standard and absent stay equivalent.
$patternChecks=0;
foreach (['Арт.6','Арт.18','Арт.31'] as $article) foreach ([[], $standardKit] as $kit) {
    $line=$items['items'][0];
    $line['draft']=array_replace($line['draft'],$kit,['article'=>$article]);
    $original=kd_surveyor_estimate_readonly_data(['items'=>[$line]],$catalog,$stored,$services);
    $standard=$line;$standard['draft']['patternPosition']='standard';
    $standardReply=kd_surveyor_estimate_readonly_data(['items'=>[$standard]],$catalog,$stored,$services);
    if ($standardReply!==$original) {
        // The quote timestamp may tick between requests; all other fields must match.
        unset($standardReply['rows'][0]['quote']['calculatedAt'],$original['rows'][0]['quote']['calculatedAt']);
        if ($standardReply!==$original) throw new RuntimeException('Explicit standard ornament changed pricing');
    }
    foreach (['center-v1',null,false,true,0,'center','bogus',[]] as $value) {
        if($value==='center-v1'&&$article==='Арт.6'&&$kit===$standardKit)continue; // Covered by the positive parity matrix above.
        $blocked=$line;$blocked['draft']['patternPosition']=$value;
        $mixed=$items;$blocked['id']='pattern-guard';$mixed['items'][]=$blocked;
        $reply=kd_surveyor_estimate_readonly_data($mixed,$catalog,$stored,$services);
        $row=$reply['rows'][2];
        if ($row['id']!=='pattern-guard'||$row['status']!=='unavailable'||$row['reason']!=='configuration_not_priced'||$row['quote']!==null||
            $reply['rows'][0]['quote']['prices']['total']!==94300||$reply['totalRub']!==null||$reply['canIssue']!==false||$reply['canReleaseProduction']!==false)
            throw new RuntimeException('Unsupported ornament accepted by standard pricing');
        $patternChecks++;
    }
}
fwrite(STDOUT,"Ornament pricing guard: {$patternChecks} blocked direct requests; 5 centered Art.6 price parity cases; explicit standard parity\n");





 // Pure server-side authorization matrix. No credentials, DB calls or real data.
 // The integration points above use the same policy for sync and quotes.
$legacyRoles=['owner'=>true,'surveyor'=>true,'welder'=>false,'painter'=>false,'sheather'=>false,'master'=>false,'contractor'=>false,'installer'=>false,'unknown'=>false,''=>false];
$accessChecks=0;
foreach ($legacyRoles as $role=>$allowed) {
    if (kd_surveyor_legacy_role_allowed($role)!==$allowed) throw new RuntimeException('Unexpected legacy role');
    $accessChecks++;
    foreach ([false,true] as $ownClient) foreach ([false,true] as $ownSurvey) {
        $session=['role'=>$role,'principal_type'=>'surveyor','principal_id'=>17];
        $client=['uuid'=>'synthetic-client','updated_by'=>$ownClient?'surveyor:17':'surveyor:18'];
        $expected=$role==='owner'||($role==='surveyor'&&($ownClient||$ownSurvey));
        if (kd_surveyor_client_scope_allowed($session,$client,$ownSurvey)!==$expected) throw new RuntimeException('Unexpected client scope');
        $accessChecks++;
    }
}
foreach ([null,1,true,[], 'Owner','owner '] as $invalid) {
    if (kd_surveyor_legacy_role_allowed($invalid)) throw new RuntimeException('Invalid role allowed');
    $accessChecks++;
}
if (kd_surveyor_client_scope_allowed(['role'=>'surveyor','principal_type'=>'surveyor','principal_id'=>17],['updated_by'=>'admin:17'],false)) throw new RuntimeException('Principal collision');
$accessChecks++;
// Source-level guards supplement, not replace, a future two-user database test.
$apiSource=file_get_contents($dist.'/backend/surveyor.php');
if (substr_count($apiSource,'$session = kd_surveyor_require_legacy_session();')!==1 ||
    substr_count($apiSource,'$session=kd_surveyor_require_legacy_session();')!==2 ||
    !str_contains($apiSource,'if ($existing) kd_surveyor_assert_client_scope($session,$existing);') ||
    !str_contains($apiSource,'kd_surveyor_assert_client_scope($session,$linkedClient);') ||
    !str_contains($apiSource,'if ($db->inTransaction()) $db->rollBack();')) throw new RuntimeException('Server authorization integration missing');
fwrite(STDOUT,"Legacy server access: {$accessChecks} authorization cases and integration anchors passed; no database used\n");

fwrite(STDOUT, "PHP gate standards checked: {$checkedStandards}; controls: " . count($cases) . "; Excel validation: 4; failures: {$failures}\n");
exit($failures ? 1 : 0);