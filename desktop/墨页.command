#!/bin/bash
# Keep this launcher next to 墨页.html. Uses only tools included with macOS.
set -eu
cd -P -- "$(/usr/bin/dirname "$0")"
page="${PWD%/}/墨页.html"
if [[ ! -f "$page" ]]; then
    echo '找不到墨页.html。请先解压，再把墨页.command 和墨页.html 放在同一个文件夹中。' >&2
    exit 1
fi

# Escape the UTF-8 bytes, including literal %, # and ? in folder names.
file_url() {
    local LC_ALL=C path="$1" i c
    printf 'file://'
    for ((i=0; i<${#path}; i++)); do
        c=${path:i:1}
        case "$c" in
            [a-zA-Z0-9./_~-]) printf '%s' "$c" ;;
            *) printf '%%%02X' "'$c" ;;
        esac
    done
}

url=$(file_url "$page")
/usr/bin/open -n -a 'Google Chrome' --args "--app=$url" 2>/dev/null ||
    /usr/bin/open -n -a 'Microsoft Edge' --args "--app=$url" 2>/dev/null ||
    /usr/bin/open -a Safari "$page" ||
    /usr/bin/open "$page"
