param([ipaddress]$Address)
$ErrorActionPreference = 'Stop'
$rsa = [System.Security.Cryptography.RSA]::Create(2048)
$request = [System.Security.Cryptography.X509Certificates.CertificateRequest]::new("CN=$Address", $rsa, [System.Security.Cryptography.HashAlgorithmName]::SHA256, [System.Security.Cryptography.RSASignaturePadding]::Pkcs1)
$san = [System.Security.Cryptography.X509Certificates.SubjectAlternativeNameBuilder]::new()
$san.AddIpAddress($Address)
$request.CertificateExtensions.Add($san.Build())
$now = [DateTimeOffset]::UtcNow
$cert = $request.CreateSelfSigned($now.AddMinutes(-10), $now.AddDays(7))
@{pfx=[Convert]::ToBase64String($cert.Export([System.Security.Cryptography.X509Certificates.X509ContentType]::Pfx)); fingerprint=$cert.GetCertHashString([System.Security.Cryptography.HashAlgorithmName]::SHA256)} | ConvertTo-Json -Compress
$cert.Dispose()
$rsa.Dispose()
