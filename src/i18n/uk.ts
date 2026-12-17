import type { en } from './en';

export const uk: Record<keyof typeof en, string> = {
  appTitle: 'WoW Stat Planner',
  appSubtitle: 'Підбирає екіпіровку, яка найближче підходить до ваших цільових вторинних характеристик.',
  loading: 'Завантажуємо дані сезону…',
  loadError: 'Не вдалося завантажити дані сезону',
  loadErrorHint: 'Подробиці:',
  retry: 'Спробувати знову',
  language: 'Мова',
  modeLabel: 'Режим',
  modeWishlist: 'Вішліст сезону',
  modeBag: 'З сумок',
  modeWishlistHint: 'Вибір серед усієї екіпіровки, доступної в цьому сезоні.',
  modeBagHint: 'Вибір серед предметів у ваших сумках (експорт SimC).',
  dataVersion: 'Дані',
  dataSeason: 'Сезон',
  dataPatch: 'Патч',
  dataDate: 'згенеровано',
  dataStale: 'Дані старші за 45 днів. Екіпіровка чи формули могли змінитися, тож результати можуть бути неактуальними.',
  inputsPlaceholder: 'Тут будуть поля вводу.',
  resultsPlaceholder: 'Тут будуть результати.',
};
