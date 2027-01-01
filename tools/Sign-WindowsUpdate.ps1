param([Parameter(Mandatory)][string]$Tag,[Parameter(Mandatory)][string]$Directory)
$ErrorActionPreference='Stop'
if ($Tag -cnotmatch '^v[0-9]+\.[0-9]+\.[0-9]+-preview$') { throw 'Expected a versioned preview tag' }
$path = Join-Path $Directory 'TouchGrass-Windows-Setup.zip'
if (!(Test-Path -LiteralPath $path -PathType Leaf)) { throw 'Missing setup ZIP' }
$keyFile=Join-Path $env:LOCALAPPDATA 'TouchGrassRelease\windows-updates-v1.dpapi'
$secret=Get-Content -LiteralPath $keyFile -Raw | ConvertTo-SecureString
$sign=@'
const fs=require("node:fs"), c=require("node:crypto");
const [path,tag]=process.argv.slice(1);
const key=c.createPrivateKey({key:Buffer.from(fs.readFileSync(0,"utf8").trim(),"base64"),format:"der",type:"pkcs8"});
const public=c.createPublicKey(key);
if (public.asymmetricKeyType!=="ed25519" || public.export({type:"spki",format:"der"}).subarray(-32).toString("hex")!=="52c7248d3fa3e1963c7178b3f29eec02726973c912fa8b3af3f9cc3f52d8afdf") throw Error("Wrong release key");
const message=Buffer.concat([Buffer.from("TouchGrass-Windows-Setup.zip\n"+tag+"\n","ascii"),fs.readFileSync(path)]);
const signature=c.sign(null,message,key);
if(signature.length!==64 || !c.verify(null,message,public,signature)) throw Error("Bad signature");
if (fs.existsSync(path+".sig")) {
    if(!fs.readFileSync(path+".sig").equals(signature)) throw Error("A different signature already exists");
} else fs.writeFileSync(path+".sig",signature,{flag:"wx"});
console.log("Verified detached signature for "+tag);
'@
$secret | ConvertFrom-SecureString -AsPlainText | node -e $sign $path $Tag
if($LASTEXITCODE){throw 'Signing failed'}
