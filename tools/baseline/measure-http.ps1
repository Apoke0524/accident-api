param(
    [Parameter(Mandatory = $true)][string]$Url,
    [Parameter(Mandatory = $true)][string]$Label,
    [Parameter(Mandatory = $true)][string]$OutputDirectory,
    [ValidateRange(1, 10)][int]$Samples = 1,
    [ValidateRange(1, 120)][int]$TimeoutSeconds = 90,
    [switch]$SaveBodies
)
$ErrorActionPreference = 'Stop'
if ($Label -notmatch '^[a-z0-9-]+$') { throw 'Use lowercase letters, digits or hyphens for Label.' }
$uri = [Uri]$Url
if ($uri.Scheme -notin @('http', 'https') -or $uri.UserInfo -or $uri.Query -match '(?i)token|secret|password|key=') {
    throw 'Only HTTP(S) URLs without credentials are supported.'
}
New-Item -ItemType Directory -Path $OutputDirectory -Force | Out-Null
$rows = @()
for ($sample = 1; $sample -le $Samples; $sample++) {
    $startedAt = [DateTimeOffset]::UtcNow.ToString('o')
    $prefix = Join-Path $OutputDirectory "$Label-$sample"
    $bodyPath = if ($SaveBodies) { "$prefix.body" } else { 'NUL' }
    $arguments = @('--silent', '--show-error', '--location', '--max-time', "$TimeoutSeconds", '--output', $bodyPath, '--write-out', '%{json}')
    if ($SaveBodies) { $arguments += @('--dump-header', "$prefix.headers") }
    $curlOutput = & curl.exe @arguments -- $Url
    $curlExit = $LASTEXITCODE
    $metrics = $curlOutput | ConvertFrom-Json
    $row = [ordered]@{
        label = $Label; sample = $sample; startedAtUtc = $startedAt
        finishedAtUtc = [DateTimeOffset]::UtcNow.ToString('o')
        url = $Url; status = $metrics.http_code; curlExit = $curlExit
        dnsMs = [math]::Round($metrics.time_namelookup * 1000, 2)
        connectMs = [math]::Round($metrics.time_connect * 1000, 2)
        tlsMs = [math]::Round($metrics.time_appconnect * 1000, 2)
        ttfbMs = [math]::Round($metrics.time_starttransfer * 1000, 2)
        totalMs = [math]::Round($metrics.time_total * 1000, 2)
        downloadedBytes = $metrics.size_download; contentType = $metrics.content_type
        redirects = $metrics.num_redirects; error = $metrics.errormsg
    }
    $rows += [pscustomobject]$row
    $row | ConvertTo-Json -Compress
}
ConvertTo-Json -InputObject @($rows) -Depth 4 | Set-Content -LiteralPath (Join-Path $OutputDirectory "$Label-results.json") -Encoding utf8
if (@($rows | Where-Object { $_.curlExit -ne 0 }).Count -gt 0) { exit 1 }
