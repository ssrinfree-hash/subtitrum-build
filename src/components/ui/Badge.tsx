const MAP: Record<string, { label: string; cls: string }> = {
  queued: { label: 'В очереди', cls: 'badge-muted' },
  downloading: { label: 'Получение файла', cls: 'badge-muted' },
  extracting: { label: 'Извлечение аудио', cls: 'badge-muted' },
  uploading: { label: 'Загрузка в облако', cls: 'badge-muted' },
  recognizing: { label: 'Распознавание', cls: 'badge-accent' },
  assembling: { label: 'Сборка субтитров', cls: 'badge-accent' },
  pending_review: { label: 'На модерации', cls: 'badge-warn' },
  published: { label: 'Опубликовано', cls: 'badge-ok' },
  approved: { label: 'Одобрено', cls: 'badge-ok' },
  rejected: { label: 'Отклонено', cls: 'badge-danger' },
  hidden: { label: 'Скрыто', cls: 'badge-muted' },
  failed: { label: 'Ошибка', cls: 'badge-danger' },
  canceled: { label: 'Отменено', cls: 'badge-muted' },
  active: { label: 'Активен', cls: 'badge-ok' },
  banned: { label: 'Заблокирован', cls: 'badge-danger' },
  frozen: { label: 'Заморожен', cls: 'badge-warn' },
  deleted: { label: 'Удалён', cls: 'badge-muted' },
  open: { label: 'Открыта', cls: 'badge-warn' },
  in_review: { label: 'В работе', cls: 'badge-accent' },
  resolved: { label: 'Решена', cls: 'badge-ok' },
  pending: { label: 'Ожидает', cls: 'badge-warn' },
  public: { label: 'Публичная', cls: 'badge-ok' },
  unlisted: { label: 'Непубличная', cls: 'badge-muted' },
  link: { label: 'По ссылке', cls: 'badge-muted' },
};

export default function Badge({ status, label }: { status: string; label?: string }) {
  const meta = MAP[status] ?? { label: status, cls: 'badge-muted' };
  return <span className={`badge ${meta.cls}`}>{label ?? meta.label}</span>;
}
