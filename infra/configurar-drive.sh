#!/usr/bin/env bash
# Conecta los respaldos con el Google Drive del taller (tecnicentrols79@gmail.com). Se hace una sola vez.
#
# Usa una llave de aplicación PROPIA del taller (Google Cloud → "ID de cliente de OAuth", tipo App de escritorio):
# la que trae rclone la comparten miles de personas y Google la bloquea seguido (error 403 rate_limit_exceeded).
#
# 1. En una PC con navegador, con rclone (https://rclone.org/downloads/), en PowerShell:
#        $j = '{"scope":"drive.file","client_id":"ID_DE_CLIENTE","client_secret":"SECRETO_DE_CLIENTE"}'
#        .\rclone authorize "drive" ([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($j)).TrimEnd('=').Replace('+','-').Replace('/','_'))
#    Entre con la cuenta del taller y permita el acceso. rclone muestra un texto {"access_token":…}.
# 2. En el servidor:   cd ~/taller && bash infra/configurar-drive.sh
#    Pegue el ID de cliente, el secreto y ese texto.
#
# Permiso "drive.file": rclone solo ve las carpetas que él mismo crea, no el resto del Drive ni los correos.
set -euo pipefail
cd "$(dirname "$0")/.."

read -rp "ID de cliente (termina en .apps.googleusercontent.com): " client_id
case "$client_id" in
  *.apps.googleusercontent.com) ;;
  *) echo "✖ Ese no parece un ID de cliente de Google."; exit 1 ;;
esac
read -rsp "Secreto de cliente (no se muestra al escribir): " client_secret
echo
[ -n "$client_secret" ] || { echo "✖ Falta el secreto de cliente."; exit 1; }

echo "Pegue el texto que mostró 'rclone authorize' (empieza con {\"access_token\" o con eyJ) y presione Enter:"
read -r token
# rclone 1.76+ lo entrega codificado (eyJ…): {"token":"{\"access_token\":…}"}
case "$token" in
  eyJ*) token="$(printf %s "$token" | tr -- "-_" "+/" | { cat; printf "%s" "$(printf "%*s" $(( (4 - ${#token} % 4) % 4 )) "" | tr " " "=")"; } | base64 -d 2>/dev/null | python3 -c "import json,sys; print(json.load(sys.stdin)['token'])" 2>/dev/null || true)" ;;
esac
case "$token" in
  \{*refresh_token*\}) ;;
  *) echo "✖ Eso no parece el texto de rclone (debe empezar con { y contener refresh_token)."; exit 1 ;;
esac

install -m 700 -d rclone
umask 077
cat > rclone/rclone.conf <<CONF
[drive]
type = drive
scope = drive.file
client_id = $client_id
client_secret = $client_secret
token = $token
CONF
chmod 600 rclone/rclone.conf

echo "▶ Probando un respaldo con copia al Drive…"
TAG="$(cat .version-actual)" docker compose up -d backup > /dev/null
sleep 3
docker compose exec -T backup backup.sh prueba-drive | tail -4
echo "Revise en drive.google.com la carpeta \"Respaldos Taller Sanchez\"."
