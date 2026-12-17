import { useEffect } from 'react';
import App from './App';
import './styles.css';

export default function CmsApp() {
  useEffect(() => {
    document.title = 'AI Learning English CMS';
    document.documentElement.lang = 'en';
    document.querySelector<HTMLLinkElement>('link[rel="icon"]')?.setAttribute('href', '/stack.png');
  }, []);
  return <App />;
}
