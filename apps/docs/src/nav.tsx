// Top bar shared by every page of the site.
const BASE = import.meta.env.BASE_URL;
export const REPO = 'https://github.com/cuikww/nusawilayah';

const LINKS = [
  { href: `${BASE}#peta`, label: 'Peta', page: '' },
  { href: `${BASE}alamat.html`, label: 'Urai alamat', page: 'alamat' },
  { href: `${BASE}unduh.html`, label: 'Unduh peta', page: 'unduh' },
  { href: `${BASE}#data`, label: 'Data', page: '' },
];

export function SiteNav({ page }: { page: 'home' | 'alamat' | 'unduh' }) {
  return (
    <div className="topbar">
      <nav aria-label="Situs" className="topbar-in">
        <a href={BASE} className="brand" aria-current={page === 'home' ? 'page' : undefined}>
          <span aria-hidden="true" className="brand-mark">51.03</span>nusawilayah
        </a>
        <ul>
          {LINKS.map((l) => (
            <li key={l.href}>
              <a href={l.href} aria-current={l.page === page ? 'page' : undefined}>{l.label}</a>
            </li>
          ))}
          <li><a href={REPO} className="gh">GitHub</a></li>
        </ul>
      </nav>
    </div>
  );
}
