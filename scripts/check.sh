#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

git diff --check
git diff --cached --check

# 只检查 Markdown 行内相对链接的本地路径，跳过网址、查询参数和锚点。
link_re='\]\(([^[:space:])]+)\)'
for doc in README.md CONTRIBUTING.md .github/pull_request_template.md docs/v1.0/*.md; do
    if [[ ! -s "$doc" ]]; then
        echo "文档缺失或为空：$doc" >&2
        exit 1
    fi
    base="$(dirname "$doc")"
    while IFS= read -r line || [[ -n "$line" ]]; do
        while [[ "$line" =~ $link_re ]]; do
            target="${BASH_REMATCH[1]}"
            line="${line#*"${BASH_REMATCH[0]}"}"
            path="${target%%[?#]*}"
            case "$path" in
                ""|*:*|/*) continue ;;
            esac
            if [[ ! -e "$base/$path" ]]; then
                echo "$doc 中的链接指向不存在的路径：$target" >&2
                exit 1
            fi
        done
    done < "$doc"
done

npm run lint
npm run build
npm run build:api -- --outDir dist-api
