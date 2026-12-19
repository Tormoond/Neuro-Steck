import { isReduced } from './journey-state';
import { onLanguageChange, translate } from './language';
import { createLeadsField } from './leads-field';

// Калькулятор старих лідів: три повзунки → лампи, клієнти, сума.
// Розрахунок чесний і простий: контакти × частка повернень × середній чек.
// Після кнопки ці самі числа потрапляють у лист (розділ «Контакт»).
const COUNTS = [100, 200, 300, 500, 750, 1000, 1500, 2000, 3000, 5000, 7500, 10000, 15000, 20000, 30000, 50000];
const RATES = [0.5, 1, 1.5, 2, 3, 4, 5, 6, 8, 10, 12];
const ORDERS = [20, 50, 100, 200, 300, 400, 500, 750, 1000, 1500, 2000, 3000, 5000, 10000];

const sectionRef = document.querySelector('.js-leads');

const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_, name) => values[name]);

const start = () => {
  const get = name => sectionRef.querySelector(`.js-leads-${name}`);
  const controls = [
    { name: 'count', stops: COUNTS },
    { name: 'rate', stops: RATES },
    { name: 'order', stops: ORDERS },
  ].map(control => ({ ...control, ref: get(control.name), valueRef: get(`${control.name}-value`) }));
  const customersRef = get('customers');
  const sumRef = get('sum');
  const legendRef = get('legend');
  const noteRef = document.querySelector('.js-contact-estimate');
  const mailRef = document.querySelector('.js-contact-mail');
  const address = mailRef.getAttribute('href').split('?')[0]; // пошта — в partials/site-contact.html
  let perBulb = 0;
  let isSent = false;

  const read = () => {
    const [count, rate, order] = controls.map(({ ref, stops }) => stops[Number(ref.value)]);
    const customers = Math.round((count * rate) / 100);
    return { count, rate, order, customers, sum: customers * order };
  };

  const format = () => {
    const language = document.documentElement.lang;
    const number = new Intl.NumberFormat(language);
    const money = new Intl.NumberFormat(language, { style: 'currency', currency: 'EUR', currencyDisplay: 'narrowSymbol', maximumFractionDigits: 0 });
    const percent = new Intl.NumberFormat(language, { style: 'percent', maximumFractionDigits: 1 });
    const { count, rate, order, customers, sum } = read();
    const plural = new Intl.PluralRules(language).select(customers);
    const forms = translate('leadsCustomers');
    return {
      count: number.format(count),
      rate: percent.format(rate / 100),
      order: money.format(order),
      customers: fill(forms[plural] ?? forms.other, { n: number.format(customers) }),
      sum: money.format(sum),
      perBulb: number.format(perBulb),
    };
  };

  // Числа з калькулятора їдуть у лист, щоб людина не писала його з нуля
  const writeMail = values => {
    if (!isSent) return;
    noteRef.textContent = fill(translate('leadsMailNote'), values);
    noteRef.hidden = false;
    const subject = encodeURIComponent(translate('leadsMailSubject'));
    const body = encodeURIComponent(fill(translate('leadsMailBody'), values));
    mailRef.setAttribute('href', `${address}?subject=${subject}&body=${body}`);
  };

  const showLegend = () => {
    legendRef.textContent = fill(translate(perBulb === 1 ? 'leadsLegendOne' : 'leadsLegend'), { n: format().perBulb });
  };

  const field = createLeadsField(get('canvas'), {
    isReduced,
    onCount: total => {
      perBulb = Math.max(1, Math.round(read().count / total));
      showLegend();
    },
  });

  const render = () => {
    const values = format();
    controls.forEach(({ name, ref, valueRef, stops }) => {
      valueRef.textContent = values[name];
      ref.setAttribute('aria-valuetext', values[name]);
      ref.style.setProperty('--fill', Number(ref.value) / (stops.length - 1));
    });
    customersRef.textContent = values.customers;
    sumRef.textContent = values.sum;
    sumRef.style.setProperty('--length', values.sum.length); // довша сума — дрібніший шрифт
    showLegend();
    writeMail(values);
  };

  const update = () => {
    const [{ ref }] = controls;
    const { count, rate } = read();
    field.set({ density: Number(ref.value) / (COUNTS.length - 1), leads: count, rate });
    render();
  };

  controls.forEach(({ ref }) => ref.addEventListener('input', update));
  get('send').addEventListener('click', () => {
    isSent = true;
    render();
  });
  onLanguageChange(render);
  update();

  // лампи загоряються, коли поле справді видно
  const observer = new IntersectionObserver(
    ([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      field.switchOn();
    },
    { threshold: 0.4 }
  );
  observer.observe(get('canvas'));
};

if (sectionRef) start();
