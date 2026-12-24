import './pages/Home/style/style.css';
import { loadAnalyzer, loadHome } from './routes';

const app = document.querySelector<HTMLElement>('#app')!;
const home = document.createElement('div');
const analyzer = document.createElement('div');
app.append(home, analyzer);

let visualizer: Awaited<ReturnType<typeof loadHome>>['default'] | undefined;
let disposeAnalyzer: (() => void) | void;
let current: 'analyzer' | 'home' | undefined;
let navigation = 0;

function openAnalyzer(file: File) {
    if (location.pathname !== '/analyzer') history.pushState({}, '', '/analyzer');
    void render(file);
}

async function render(file?: File) {
    const isAnalyzerUrl = location.pathname.replace(/\/$/, '') === '/analyzer';
    if (isAnalyzerUrl && !file && current !== 'analyzer') history.replaceState({}, '', '/?view=analyzer');
    const section = isAnalyzerUrl && (file || current === 'analyzer') ? 'analyzer' : 'home';
    const uploadVisible = new URLSearchParams(location.search).get('view') === 'analyzer';
    const request = ++navigation;
    if (section === current) {
        if (section === 'home' && uploadVisible) visualizer?.showUpload();
        return;
    }

    const target = section === 'analyzer' ? analyzer : home;
    try {
        if (section === 'analyzer') {
            const { default: page } = await loadAnalyzer();
            if (request !== navigation) return;
            visualizer?.suspend();
            home.hidden = true;
            target.hidden = false;
            target.innerHTML = page.render();
            disposeAnalyzer = page.init(file);
        } else {
            const { default: page } = await loadHome();
            if (request !== navigation) return;
            disposeAnalyzer?.();
            disposeAnalyzer = undefined;
            analyzer.replaceChildren();
            analyzer.hidden = true;
            target.hidden = false;
            if (!visualizer) {
                target.innerHTML = page.render();
                page.init(openAnalyzer, uploadVisible);
                visualizer = page;
            } else {
                visualizer.resume(uploadVisible);
            }
        }
        document.title = section === 'analyzer' ? 'Music Analyzer' : 'Music Visualizer';
        if (current) target.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true });
        window.scrollTo(0, 0);
        current = section;
        app.querySelector('[data-route-error]')?.remove();
    } catch (error) {
        if (request !== navigation) return;
        console.error(error);
        const status = document.createElement('p');
        status.dataset.routeError = '';
        status.setAttribute('role', 'alert');
        status.textContent = 'This section couldn’t load. Refresh to try again.';
        app.querySelector('[data-route-error]')?.remove();
        app.prepend(status);
    }
}

document.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = (event.target as Element).closest<HTMLAnchorElement>('a[data-link]');
    if (!link || link.origin !== location.origin) return;
    event.preventDefault();
    if (location.href !== link.href) history.pushState({}, '', link.href);
    void render();
});

window.addEventListener('popstate', () => void render());
void render();
