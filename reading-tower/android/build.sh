#!/usr/bin/env bash
# 打包：SDK=<含 build-tools/34.0.0 与 platforms/android-34 的目录> KEY=<签名密钥.p12> KEYPASS=<密码> ./build.sh
# 用 JDK 17 以上编译时，build-tools 自带的 d8 会崩溃，请用 R8=<r8-8.7 以上的 jar>（谷歌 maven：com.android.tools:r8）
# 签名密钥绝不能提交到仓库。换了密钥，旧版 App 就无法直接升级。
set -euo pipefail
cd "$(dirname "$0")"; B=$SDK/build-tools/34.0.0; J=$SDK/platforms/android-34/android.jar; O=$(mktemp -d)
$B/aapt2 compile --dir res -o $O/res.zip
$B/aapt2 link -I $J --manifest AndroidManifest.xml --java $O/gen -o $O/a.apk $O/res.zip
mkdir $O/cls; javac -nowarn -source 8 -target 8 -bootclasspath $J -d $O/cls $(find src $O/gen -name '*.java')
java -cp "${R8:-$B/lib/d8.jar}" com.android.tools.r8.D8 --release --lib $J --min-api 24 --output $O $(find $O/cls -name '*.class')
(cd $O && zip -qj a.apk classes.dex)
$B/zipalign -f 4 $O/a.apk $O/b.apk
$B/apksigner sign --ks "$KEY" --ks-pass env:KEYPASS --out ../yedu.apk $O/b.apk
$B/apksigner verify --print-certs ../yedu.apk; rm -f ../yedu.apk.idsig; rm -rf $O
