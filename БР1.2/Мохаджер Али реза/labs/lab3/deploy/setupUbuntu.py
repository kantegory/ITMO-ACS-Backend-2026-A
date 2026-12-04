#!/usr/bin/env python3
"""Первичная настройка Ubuntu-сервера для развёртывания CarpetShop.

Запускать от root (или через sudo), например:
    sudo python3 setupUbuntu.py -u username -n carpetshop -d -k ~/id_ed25519.pub -s -f
"""
import os
import subprocess
import sys
from argparse import ArgumentParser
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
WEB_GROUP = "web"
WWW_DIR = Path("/var/www")
APPS_DIR = WWW_DIR / "apps"      # сюда клонируется проект (/var/www/apps/carpetshop)
HTML_DIR = WWW_DIR / "html"
SSHD_CONFIG = Path("/etc/ssh/sshd_config")


def run(cmd, check=True):
    print("+", " ".join(cmd))
    return subprocess.run(cmd, check=check)


def succeeds(cmd):
    return subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0


def ensure_group():
    if not succeeds(["getent", "group", WEB_GROUP]):
        run(["addgroup", WEB_GROUP])


def create_dirs():
    """/var/www, /var/www/html, /var/www/apps с группой web и setgid-битом."""
    ensure_group()
    for d in (WWW_DIR, HTML_DIR, APPS_DIR):
        d.mkdir(parents=True, exist_ok=True)
    run(["chown", "-R", f":{WEB_GROUP}", str(WWW_DIR)])
    # 2775: rwxrwxr-x + setgid, чтобы новые файлы и каталоги наследовали группу web
    for d in (WWW_DIR, HTML_DIR, APPS_DIR):
        run(["chmod", "2775", str(d)])


def set_hostname(hostname):
    run(["hostnamectl", "set-hostname", hostname])


def create_user(username):
    ensure_group()
    if not succeeds(["id", username]):
        run(["adduser", username])  # интерактивно спросит пароль
    run(["usermod", "-aG", "sudo", username])
    run(["usermod", "-aG", WEB_GROUP, username])

    sudoers = Path(f"/etc/sudoers.d/{username}")
    sudoers.write_text(f"{username} ALL=(ALL) NOPASSWD:ALL\n")
    os.chmod(sudoers, 0o440)
    # проверяем синтаксис, чтобы кривой файл не сломал sudo
    if not succeeds(["visudo", "-cf", str(sudoers)]):
        sudoers.unlink()
        sys.exit(f"Ошибка: некорректный sudoers-файл для {username}, он удалён")


def install_key(username, key):
    """key - путь к публичному ключу или сам текст ключа."""
    key_path = Path(key).expanduser()
    key_text = key_path.read_text().strip() if key_path.is_file() else key.strip()

    ssh_dir = Path(f"/home/{username}/.ssh")
    ssh_dir.mkdir(mode=0o700, exist_ok=True)
    auth = ssh_dir / "authorized_keys"
    existing = auth.read_text() if auth.exists() else ""
    if key_text not in existing:
        with auth.open("a") as f:
            f.write(key_text + "\n")
    os.chmod(auth, 0o600)
    run(["chown", "-R", f"{username}:{username}", str(ssh_dir)])


def configure_sshd():
    src = BASE_DIR / "sshd_config.default"
    backup = SSHD_CONFIG.with_suffix(".bak")
    if not backup.exists():
        run(["cp", str(SSHD_CONFIG), str(backup)])
    run(["cp", str(src), str(SSHD_CONFIG)])
    # перед перезапуском проверяем конфиг, при ошибке откатываемся
    if not succeeds(["sshd", "-t"]):
        run(["cp", str(backup), str(SSHD_CONFIG)])
        sys.exit("Ошибка: sshd_config некорректен, восстановлена предыдущая версия")
    run(["systemctl", "restart", "ssh"])


def configure_firewall():
    """Наружу открыты только ssh, http и https. Остальное (3001-3005, 5432, 15672) закрыто."""
    run(["ufw", "allow", "OpenSSH"])  # сначала ssh, чтобы не потерять доступ
    run(["ufw", "allow", "80/tcp"])
    run(["ufw", "allow", "443/tcp"])
    run(["ufw", "--force", "enable"])


def main():
    parser = ArgumentParser(description='Simple util for server bootstraping')
    parser.add_argument('-n', action='store', dest='hostname', type=str, help='Server hostname')
    parser.add_argument('-u', action='store', dest='username', type=str, help='Your username')
    parser.add_argument('-k', action='store', dest='key', type=str,
                        help='Public ssh key (file path or key text) for the new user')
    parser.add_argument('-d', action='store_true', dest='dirs', help='Create default development directories')
    parser.add_argument('-s', action='store_true', dest='ssh', help='Set default sshd settings')
    parser.add_argument('-f', action='store_true', dest='firewall', help='Enable ufw (ssh, 80, 443 only)')

    args = parser.parse_args()

    if os.geteuid() != 0:
        sys.exit("Запустите скрипт от root: sudo python3 setupUbuntu.py ...")

    if args.key and not args.username:
        sys.exit("Ключ -k нужно указывать вместе с -u username")

    if args.dirs:
        create_dirs()

    if args.hostname:
        set_hostname(args.hostname)

    if args.username:
        create_user(args.username)
        if args.key:
            install_key(args.username, args.key)

    if args.ssh:
        if not args.key:
            print("ВНИМАНИЕ: после применения конфига вход по паролю и под root будет отключён.")
            print("Убедитесь, что ваш ssh-ключ уже лежит в ~/.ssh/authorized_keys нового пользователя.")
            if input("Продолжить? [y/N] ").strip().lower() != "y":
                sys.exit("Отменено, sshd не изменён")
        configure_sshd()

    if args.firewall:
        configure_firewall()


if __name__ == "__main__":
    main()
