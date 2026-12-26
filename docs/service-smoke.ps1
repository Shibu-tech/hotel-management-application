param(
    [ValidateSet(8181, 8182)][int]$Port = 8182,
    [string]$ServiceName = 'Evening water bottles'
)
# Run only against the isolated QA server.
$ErrorActionPreference = 'Stop'
$base = "http://127.0.0.1:$Port/api"
$staff = '/hotels/room-service-preview/room-service'
$guest = '/guest-auth/room-service'
function Invoke-ServiceCheck($method, $path, $body, $expected = 200) {
    $argsList = @('-sS','-X',$method,'-b',$jar,'-c',$jar,'-H','Content-Type: application/json','-w',"`n%{http_code}",($base+$path))
    $token = (Get-Content $jar | Where-Object { $_ -match "`tXSRF-TOKEN`t" } | Select-Object -Last 1) -split "`t"
    if ($token[-1]) { $argsList += @('-H', "X-XSRF-TOKEN: $($token[-1])") }
    if ($body) {
        $argsList += @('--data-binary','@-')
        $raw = ($body | ConvertTo-Json -Compress) | curl.exe @argsList
    } else { $raw = curl.exe @argsList }
    if ($LASTEXITCODE -or $raw[-1] -ne "$expected") { throw "$method $path failed ($($raw[-1]))" }
    Write-Host "$method $path $expected"
    if ($expected -ne 204) { ($raw | Select-Object -SkipLast 1) -join "`n" | ConvertFrom-Json }
}
$jar = [IO.Path]::GetTempFileName()
try {
    $null = Invoke-ServiceCheck GET /health
    $null = Invoke-ServiceCheck POST /auth/login @{email='manager@preview.test';password=$env:QA_PASSWORD}
    $suffix = [guid]::NewGuid().ToString('N').Substring(0,8)
    $category = Invoke-ServiceCheck POST "$staff/categories" @{name="Test $suffix";kind='SERVICE'} 201
    $null = Invoke-ServiceCheck PUT "$staff/categories/$($category.code)" @{name="Updated $suffix";kind='SERVICE'}
    $list = Invoke-ServiceCheck GET "$staff/categories"
    if ("Updated $suffix" -notin $list.name) { throw 'Category rename missing' }
    $null = Invoke-ServiceCheck POST "$staff/categories" @{name=" updated $suffix ";kind='SERVICE'} 400
    $null = Invoke-ServiceCheck DELETE "$staff/categories/$($category.code)" $null 204
    $null = Invoke-ServiceCheck POST /guest-auth/login @{hotelId=1;identifier='guest@preview.test';roomNumber='101'}
    $offers = Invoke-ServiceCheck GET "$guest/catalog"
    $offer = $offers | Where-Object { $_.item.settings.name -eq $ServiceName }
    if (!$offer -or $offer.nextPriceMinor -ne 0 -or !$offer.item.settings.quantifiable) { throw 'Expected a complimentary quantifiable QA service' }
    $request = @{requestId=[guid]::NewGuid().ToString();serviceId=$offer.item.id;expectedPriceMinor=0;quantity=3;requestedFor='2000-01-01T00:00:00Z'}
    (Invoke-ServiceCheck POST $guest $request 400).message
    $request.requestedFor = '2099-01-01T00:00:00Z'
    (Invoke-ServiceCheck POST $guest $request 400).message
    $request.requestedFor = [DateTime]::UtcNow.AddMinutes(15).ToString('o')
    $created = Invoke-ServiceCheck POST $guest $request 201
    $again = Invoke-ServiceCheck POST $guest $request 201
    $stored = @(Invoke-ServiceCheck GET $guest | Where-Object { $_.id -eq $created.id })
    if ($again.id -ne $created.id -or $stored.Count -ne 1 -or $stored[0].status -ne 'QUEUED') { throw 'Retry or persistence failed' }
    if ($stored[0].quantity -ne 3) { throw 'Guest quantity was not stored' }
    foreach ($account in 'manager','rooms','agent','supervisor') {
        $null = Invoke-ServiceCheck POST /auth/login @{email="$account@preview.test";password=$env:QA_PASSWORD}
        $matching = @(Invoke-ServiceCheck GET $staff | Where-Object { $_.id -eq $created.id })
        if ($account -in 'rooms','agent') {
            if ($matching.Count -ne 1 -or $matching[0].quantity -ne 3) { throw "$account cannot see quantity three" }
        } elseif ($matching.Count -ne 0) { throw "$account unexpectedly received the task" }
        Write-Host "$account visibility verified"
    }
    $null = Invoke-ServiceCheck POST "$guest/$($created.id)/actions" @{action='CANCEL';version=$created.version}
    Write-Host "$($created.reference) persisted once and cancelled"
} finally {
    Remove-Item -LiteralPath $jar
}
