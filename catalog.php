<?php
header('Content-Type: application/json; charset=utf-8'); header('Cache-Control: no-store');
$rows=json_decode(file_get_contents(__DIR__.'/catalog-data/products.json'),true); if(!is_array($rows)){http_response_code(503);exit('[]');} echo json_encode(array_values(array_filter($rows,fn($p)=>$p['published']??true)),JSON_UNESCAPED_UNICODE|JSON_INVALID_UTF8_SUBSTITUTE);
