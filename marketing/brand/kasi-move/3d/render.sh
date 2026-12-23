#!/usr/bin/env bash
# Renders the app's 20 pictures, and three larger ones for the portal, and packs them into their slots (README.md).
#   BLENDER=/path/to/blender ./render.sh [folder for the full-size renders]
set -euo pipefail
cd "$(dirname "$0")"
repo="$(cd ../../../.. && pwd)"
out="${1:-$repo/.renders}"
mkdir -p "$out/portal"
b() { "${BLENDER:-blender}" -b --factory-startup --python-exit-code 1 -P "$@"; }

b things.py -- which=grocery,pharmacy,fashion,hardware w=504 h=360 n=40 out="$out/"
b cars.py -- which=sedan,minivan,bakkie w=660 h=390 n=48 out="$out/"
b bike.py -- w=660 h=390 n=64 out="$out/bicycle.png"
b things.py -- which=food w=558 h=648 n=40 out="$out/"
b cars.py -- which=minibus w=642 h=570 n=40 out="$out/"
b things.py -- which=basket,pharmacybag,parcel,stage,cash,shoplist w=560 h=420 n=40 out="$out/"
b scooter.py -- w=1050 h=990 n=40 out="$out/scooter.png"

b things.py -- which=food,fashion,hardware w=560 h=420 n=40 out="$out/portal/"

node pack.cjs "$repo" "$out" "$repo/apps/customer-app/assets/images/look"
node pack.cjs "$repo" "$out/portal" "$repo/apps/merchant-portal/src/images" portal
