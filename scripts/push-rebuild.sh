#!/usr/bin/env bash
# Коммит текущих изменений, проверки, production-сборка и пуш из ветки main.
# Использование:
#   ./scripts/push-rebuild.sh                 # ветка main, сообщение по умолчанию
#   ./scripts/push-rebuild.sh main "текст"    # своя ветка и сообщение
#   SKIP_CHECKS=1 ./scripts/push-rebuild.sh   # пропустить typecheck/lint/test
set -euo pipefail

cd "$(dirname "$0")/.."

BRANCH="${1:-main}"
COMMIT_MESSAGE="${2:-feat: светлая тема в стиле Яндекс Такси и фикс кнопки настроек}"

CURRENT_BRANCH="$(git branch --show-current)"
if [ "$CURRENT_BRANCH" != "$BRANCH" ]; then
  echo "Переключаюсь с ветки '$CURRENT_BRANCH' на '$BRANCH'..."
  git switch "$BRANCH"
fi

if ! git diff --quiet || ! git diff --cached --quiet || [ -n "$(git ls-files --others --exclude-standard)" ]; then
  git add -A
  git commit -m "$COMMIT_MESSAGE"
else
  echo "Нет изменений для коммита."
fi

echo "Синхронизация с origin/$BRANCH..."
git pull --rebase origin "$BRANCH"

if [ "${SKIP_CHECKS:-0}" != "1" ]; then
  echo "Проверки: typecheck, lint, tests..."
  npm run typecheck
  npm run lint
  npm test
fi

echo "Production-сборка..."
npm run build

echo "Пуш в origin/$BRANCH..."
git push origin "$BRANCH"

echo "Готово: ветка $BRANCH отправлена в origin, production-сборка завершена."
