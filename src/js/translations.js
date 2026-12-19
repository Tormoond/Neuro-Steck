// Переклади. Англійські тексти живуть у HTML (partials) — це мова за замовчуванням.
// Ключ відповідає атрибуту data-i18n="…" (текст) або data-i18n-label="…" (aria-label / alt).
export const LANGUAGES = {
  en: { label: 'EN', name: 'English' },
  uk: { label: 'UA', name: 'Українська' },
  cs: { label: 'CZ', name: 'Čeština' },
};
export const DEFAULT_LANGUAGE = 'en';

export const translations = {
  uk: {
    pageTitle: 'Neuro-Steck — Майбутнє вже тут',
    tagline: 'Майбутнє вже тут.',
    hint: 'Гортайте, щоб увімкнути',
    hintTouch: 'Проведіть пальцем угору',

    navServices: 'Послуги',
    navStudio: 'Студія',
    navContact: 'Контакт',
    navStrategy: 'AI-стратегія',
    navAutomation: 'Агенти й автоматизація',
    navIntegration: 'Інтеграція та запуск',
    navBulb: 'Лампа',
    navVision: 'Візія',
    navWork: 'Проєкти',
    navAbout: 'Про нас',

    labelHome: 'Neuro-Steck, на початок',
    labelMain: 'Головне меню',
    labelSections: 'Розділи',
    labelLanguage: 'Мова',
    labelOpenMenu: 'Відкрити меню',
    labelCloseMenu: 'Закрити меню',
    labelIntro: 'Інтро-анімація',
    intro: 'Інтро',

    siteEyebrow: 'AI-студія',
    siteCtaWork: 'Дивитися проєкти',
    siteWorkTitle: 'Вибрані проєкти',

    visionTitle: 'Нейронні ідеї. <em>Увімкнено.</em>',
    visionText: 'Створюємо AI-продукти, які одразу працюють у вашому бізнесі.',

    work1Label: 'Проєкт 1',
    work1Title: 'Назва проєкту 1',
    work1Type: 'AI-агент',
    work1Text: 'Тут буде опис проєкту: що ви створили і для кого.',
    work2Label: 'Проєкт 2',
    work2Title: 'Назва проєкту 2',
    work2Type: 'Автоматизація',
    work2Text: 'Тут буде опис проєкту: яку проблему він розв’язав.',
    work3Label: 'Проєкт 3',
    work3Title: 'Назва проєкту 3',
    work3Type: 'Вебпродукт',
    work3Text: 'Тут буде опис проєкту: який результат він приніс.',

    servicesTitle: 'Думаємо. Створюємо. Запускаємо.',
    thinkName: 'Думаємо',
    thinkText: 'Знаходимо, де AI справді економить ваш час.',
    buildName: 'Створюємо',
    buildText: 'Агенти, автоматизації та сайти під ваші задачі.',
    launchName: 'Запускаємо',
    launchText: 'Підключаємо до ваших інструментів і вмикаємо.',

    aboutTitle: 'Людина за цим світлом',
    aboutText: 'Розкажіть відвідувачам, хто ви і чому заснували Neuro-Steck.',
    aboutPhoto: 'Портрет засновника Neuro-Steck біля високого вікна',

    contactTitle: 'Увімкнімо <em>ваш проєкт.</em>',
    contactText: 'Розкажіть про свою ідею, і ми відповімо планом.',
    contactButton: 'Написати нам',
    rights: 'Усі права захищено.',
  },

  cs: {
    pageTitle: 'Neuro-Steck — Budoucnost je tady',
    tagline: 'Budoucnost je tady.',
    hint: 'Rolujte a rozsviťte',
    hintTouch: 'Přejeďte prstem nahoru',

    navServices: 'Služby',
    navStudio: 'Studio',
    navContact: 'Kontakt',
    navStrategy: 'AI strategie',
    navAutomation: 'Agenti a automatizace',
    navIntegration: 'Integrace a spuštění',
    navBulb: 'Žárovka',
    navVision: 'Vize',
    navWork: 'Projekty',
    navAbout: 'O nás',

    labelHome: 'Neuro-Steck, na začátek',
    labelMain: 'Hlavní menu',
    labelSections: 'Sekce',
    labelLanguage: 'Jazyk',
    labelOpenMenu: 'Otevřít menu',
    labelCloseMenu: 'Zavřít menu',
    labelIntro: 'Intro animace',
    intro: 'Intro',

    siteEyebrow: 'AI studio',
    siteCtaWork: 'Zobrazit projekty',
    siteWorkTitle: 'Vybrané projekty',

    visionTitle: 'Neuronové nápady. <em>Zapnuto.</em>',
    visionText: 'Navrhujeme a vyvíjíme AI produkty, které se zapojí přímo do vašeho podnikání.',

    work1Label: 'Projekt 1',
    work1Title: 'Název projektu 1',
    work1Type: 'AI agent',
    work1Text: 'Zástupný text. Napište, co jste vytvořili a pro koho.',
    work2Label: 'Projekt 2',
    work2Title: 'Název projektu 2',
    work2Type: 'Automatizace',
    work2Text: 'Zástupný text. Napište, jaký problém projekt vyřešil.',
    work3Label: 'Projekt 3',
    work3Title: 'Název projektu 3',
    work3Type: 'Webový produkt',
    work3Text: 'Zástupný text. Napište, jaký výsledek projekt přinesl.',

    servicesTitle: 'Myslíme. Tvoříme. Spouštíme.',
    thinkName: 'Myslíme',
    thinkText: 'Najdeme, kde vám AI opravdu ušetří čas.',
    buildName: 'Tvoříme',
    buildText: 'Agenti, automatizace a weby na míru.',
    launchName: 'Spouštíme',
    launchText: 'Napojíme je na vaše nástroje a zapneme.',

    aboutTitle: 'Člověk za tím světlem',
    aboutText: 'Řekněte návštěvníkům, kdo jste a proč jste založili Neuro-Steck.',
    aboutPhoto: 'Portrét zakladatele Neuro-Steck u vysokého okna',

    contactTitle: 'Rozsviťme <em>váš projekt.</em>',
    contactText: 'Popište nám svůj nápad a my odpovíme plánem.',
    contactButton: 'Napište nám',
    rights: 'Všechna práva vyhrazena.',
  },
};
