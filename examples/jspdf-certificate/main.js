import { certificate, prepare } from './certificate.js';

const ready = prepare();
document.querySelector('form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const name = new FormData(event.target).get('name');
  await ready;
  certificate(name).save('certificate.pdf');
});
