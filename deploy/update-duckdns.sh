#!/bin/sh
# Mantiene tu subdominio gratuito de DuckDNS apuntando a la IP del servidor.
# Uso (cron cada 5 min):  */5 * * * * /home/ubuntu/PNGTuberStudio/deploy/update-duckdns.sh
# Rellena estos dos valores (los ves en https://www.duckdns.org al iniciar sesión):
DOMAIN="mipngtuber"
TOKEN="tu-token-de-duckdns"
curl -s "https://www.duckdns.org/update?domains=${DOMAIN}&token=${TOKEN}&ip=" -o /tmp/duckdns.log
