import DefaultTheme from 'vitepress/theme-without-fonts';
import Home from './Home.vue';
import Playground from './Playground.vue';
import './style.css';

export default {
  extends: DefaultTheme,
  enhanceApp({ app }: { app: { component(name: string, component: unknown): void } }) {
    app.component('JuktoHome', Home);
    app.component('JuktoPlayground', Playground);
  },
};
