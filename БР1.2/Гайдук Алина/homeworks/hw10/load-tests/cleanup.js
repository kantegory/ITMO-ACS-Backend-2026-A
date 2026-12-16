import { request } from './helpers.js';

// k6 передаёт в teardown исходные данные setup, без изменений из виртуальных пользователей.
// Отбираем свои комментарии по метке запуска и автору до удаления, чтобы не сдвигать страницы.
function findComments(recipeId, prefix, tokens) {
  const matches = [];
  for (let offset = 0; ; offset += 100) {
    const path = `/api/v1/recipes/${recipeId}/comments?limit=100&offset=${offset}`;
    const page = request('GET', path, { phase: 'cleanup' }).json();
    for (const comment of page.data) {
      const token = tokens.get(comment.author.username);
      if (token && comment.content.startsWith(prefix)) {
        matches.push({ id: comment.id, token, hasReplies: !!comment.replies?.length });
      }
    }
    if (page.data.length < 100 || offset + page.data.length >= page.pagination.total) break;
  }
  return matches;
}

export function teardown({ users, recipeIds, commentPrefix }) {
  if (!commentPrefix) throw new Error('В данных запуска нет метки комментариев');
  const tokens = new Map(users.map(user => [user.username, user.token]));
  let removed = 0;
  const errors = [];
  for (const recipeId of recipeIds) {
    let comments;
    try {
      comments = findComments(recipeId, commentPrefix, tokens);
    } catch (error) {
      errors.push(error.message);
      continue;
    }
    for (const { id, token, hasReplies } of comments) {
      // DELETE в RecipeHub удаляет всю ветку, включая ответы других пользователей.
      if (hasReplies) {
        errors.push(`Комментарий ${id} оставлен, у него есть ответы`);
        continue;
      }
      try {
        request('DELETE', `/api/v1/comments/${id}`, { phase: 'cleanup', token, statuses: [204] });
        removed++;
      } catch (error) {
        errors.push(error.message);
      }
    }
  }
  if (errors.length) {
    throw new Error(`Ошибок очистки ${commentPrefix}${errors.length}. ${errors[0]}`);
  }
  console.log(`Удалено тестовых комментариев: ${removed}`);
  return removed;
}
