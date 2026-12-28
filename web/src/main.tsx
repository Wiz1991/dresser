import './theme.css';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { changePage } from './app/page-transition.ts';
import { watchInstall } from './lib/install.tsx';
import { watchBrowserSwipes } from './lib/motion/browser-swipe.ts';
import { watchPictures } from './lib/motion/shared-picture.ts';
import { startPwa } from './lib/pwa.tsx';
import { setPageTransition } from './lib/route.ts';

watchInstall();
watchPictures();
watchBrowserSwipes();
setPageTransition(changePage);
createRoot(document.getElementById('root')!).render(<App />);
startPwa();
