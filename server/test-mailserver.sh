#!/bin/sh
# Starts a docker-mailserver with two mailboxes for the integration tests and
# for development. Everything in it is made up. "stop" removes it again.
set -eu
name=webmail-mailserver
# With the version, so that tests do not change without a reason.
image=${MAILSERVER_IMAGE:-ghcr.io/docker-mailserver/docker-mailserver:18.1.0}
domain=lindenhof.example
password=Lindenhof-2026!

docker rm -f "$name" >/dev/null 2>&1 || true
[ "${1:-start}" = stop ] && exit 0

docker create --name "$name" --hostname "mail.$domain" \
  -p 127.0.0.1:19993:993 -p 127.0.0.1:19465:465 -p 127.0.0.1:14190:4190 \
  -e ENABLE_MANAGESIEVE=1 \
  -e ENABLE_CLAMAV=0 -e ENABLE_FAIL2BAN=0 -e ENABLE_AMAVIS=0 \
  -e ENABLE_SPAMASSASSIN=0 -e ENABLE_OPENDKIM=0 -e ENABLE_OPENDMARC=0 \
  -e ENABLE_POLICYD_SPF=0 -e SPOOF_PROTECTION=1 \
  -e SSL_TYPE=manual -e SSL_CERT_PATH=/etc/webmail-cert.pem \
  -e SSL_KEY_PATH=/etc/webmail-key.pem "$image" >/dev/null

files=$(mktemp -d)
trap 'rm -rf "$files"' EXIT
openssl req -x509 -newkey rsa:2048 -nodes -days 30 -subj "/CN=mail.$domain" \
  -keyout "$files/webmail-key.pem" -out "$files/webmail-cert.pem" 2>/dev/null
docker cp -q "$files/webmail-key.pem" "$name:/etc/"
docker cp -q "$files/webmail-cert.pem" "$name:/etc/"
docker start "$name" >/dev/null

# It waits for the first mailbox before it really starts.
for who in mira theo; do
  docker exec "$name" setup email add "$who@$domain" "$password"
done
for alias in post shop admin; do
  docker exec "$name" setup alias add "$alias@$domain" "mira@$domain"
done
docker exec "$name" setup quota set "mira@$domain" 2G

for _ in $(seq 60); do
  if docker exec "$name" doveadm auth test "mira@$domain" "$password" >/dev/null 2>&1 &&
    docker exec "$name" sh -c 'ss -ltn | grep -q ":465 "'; then
    cat <<END
Ready. For .env:
  MAIL_HOST="127.0.0.1"
  IMAP_PORT="19993"
  IMAP_SECURITY="tls"
  SMTP_PORT="19465"
  SMTP_SECURITY="tls"
  SIEVE_PORT="14190"
  MAIL_TLS_VERIFY="false"
Sign in as mira@$domain or theo@$domain with $password
END
    exit 0
  fi
  sleep 1
done
docker logs --tail 50 "$name"
exit 1
