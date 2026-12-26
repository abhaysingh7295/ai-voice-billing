import { Boxes, ShoppingCart, FilePlus2, FileText, KeyRound, LogOut, Package, Settings2, Users } from 'lucide-react'

const links = [
  { page: 'Sales History', href: '#sales', icon: FileText },
  { page: 'Billing', label: 'POS Billing', href: '#billing', icon: FilePlus2 },
  { page: 'Products', href: '#products', icon: Package },
  { page: 'Customers', href: '#customers', icon: Users },
  { page: 'Suppliers', href: '#suppliers', icon: Package, manager: true },
  { page: 'Inventory', href: '#inventory', icon: Boxes, manager: true },
  { page: 'Purchases', href: '#purchases', icon: ShoppingCart, manager: true },
  { page: 'Settings', label: 'Shop Settings', href: '#settings', icon: Settings2, owner: true },
  { page: 'Users', label: 'Users & roles', href: '#users', icon: Users, owner: true },
  { page: 'Account', label: 'My account', href: '#account', icon: KeyRound },
]

export default function Sidebar({ user, activePage, setActivePage, logout }) {
  const selected = activePage === 'Archive' ? 'Sales History' : activePage
  const visible = links.filter(link => (!link.owner || user.role === 'Owner/Admin') &&
    (!link.manager || user.role !== 'Cashier'))
  return <aside className="sidebar">
    <a className="brand" href="#sales" onClick={() => setActivePage('Sales History')}><span className="brand-mark"><AudioMark /></span><span>Vocal<span className="brand-period">.</span></span></a>
    <div className="workspace-switch"><div className="workspace-avatar">G</div><div className="workspace-copy"><b>Grocery shop</b><small>Local workspace</small></div></div>
    <div className="nav-label">WORKSPACE</div>
    <nav className="nav-main">
      {visible.map(({ page, href, label, icon: Icon }) =>
        <a key={page} href={href} className={selected === page ? 'nav-link active' : 'nav-link'}
          aria-current={selected === page ? 'page' : undefined} onClick={() => setActivePage(page)}>
          <Icon />{label || page}
        </a>)}
    </nav>
    <div className="sidebar-bottom"><div className="help-card"><div><b>{user.displayName}</b><p>{user.role}</p><button className="row-more" onClick={logout}><LogOut size={13} /> Sign out</button></div></div></div>
  </aside>
}

function AudioMark() { return <svg viewBox="0 0 32 32" fill="none" aria-hidden="true"><path d="M5 18.5v-5a2 2 0 0 1 4 0v5a2 2 0 0 1-4 0ZM12 23V9a2 2 0 0 1 4 0v14a2 2 0 0 1-4 0ZM19 19v-6a2 2 0 0 1 4 0v6a2 2 0 0 1-4 0ZM26 17v-2a2 2 0 0 1 4 0v2a2 2 0 0 1-4 0Z" fill="currentColor" /></svg> }
