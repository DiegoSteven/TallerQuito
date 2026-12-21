#!/usr/bin/env bash
# Conecta los respaldos con el Google Drive del taller (tecnicentrols79@gmail.com). Se hace una sola vez.
#
# 1. En una PC con navegador, instale rclone (PowerShell:  winget install Rclone.Rclone) y ejecute:
#        rclone authorize "drive" "eyJzY29wZSI6ImRyaXZlLmZpbGUifQ"
#    Se abre Google: entre con la cuenta del taller y permita el acceso. rclone muestra un texto {"access_token":…}.
# 2. En el servidor:   cd ~/taller && bash infra/configurar-drive.sh     y pegue ese texto.
#
# Permiso "drive.file": rclone solo ve las carpetas que él mismo crea, no el resto del Drive ni los correos.
set -euo pipefail
cd "$(dirname "$0")/.."

echo "Pegue el texto que mostró 'rclone authorize' (empieza con {\"access_token\") y presione Enter:"
read -rs token
echo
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
token = $token
CONF
chmod 600 rclone/rclone.conf

echo "▶ Probando un respaldo con copia al Drive…"
TAG="$(cat .version-actual)" docker compose up -d backup > /dev/null
sleep 3
docker compose exec -T backup backup.sh prueba-drive | tail -4
echo "Revise en drive.google.com la carpeta \"Respaldos Taller Sanchez\"."
