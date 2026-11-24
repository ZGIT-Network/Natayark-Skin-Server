type Item = { href: string; label: string; icon: string; exact?: boolean; paths?: string[] };
type Group = { label: string; items: Item[] };

const library: Item = { href: '/skinlib', label: 'general.skinlib', icon: 'archive' };
const account: Item = { href: '/user', label: 'general.user-center', icon: 'layout-dashboard', exact: true };
const applications: Item = { href: '/user/applications', label: 'general.oauth-manage', icon: 'code-xml' };

const adminGroups: Group[] = [
  {
    label: 'admin.nav.operations',
    items: [
      { href: '/admin', label: 'admin.dashboard', icon: 'layout-dashboard', exact: true },
      { href: '/admin/reports?status=pending', label: 'general.report-manage', icon: 'flag' },
      { href: '/admin/users', label: 'general.user-manage', icon: 'users', paths: ['/admin/closet'] },
      { href: '/admin/players', label: 'general.player-manage', icon: 'gamepad-2' },
      { href: '/admin/textures', label: 'admin.textures', icon: 'image' },
      { href: '/admin/notifications', label: 'admin.notifications', icon: 'mail' },
    ],
  },
  {
    label: 'admin.nav.configuration',
    items: [
      { href: '/admin/settings', label: 'admin.settings', icon: 'settings' },
      { href: '/admin/clients', label: 'admin.clients', icon: 'code-xml' },
      { href: '/admin/translations', label: 'general.i18n', icon: 'languages', paths: ['/admin/i18n'] },
    ],
  },
  {
    label: 'admin.nav.monitoring',
    items: [
      { href: '/admin/status', label: 'admin.status', icon: 'server' },
      { href: '/admin/ygg-log', label: 'admin.ygg-log', icon: 'scroll-text' },
    ],
  },
  { label: 'general.back', items: [account, library] },
];

const userGroups: Group[] = [
  {
    label: 'general.user-center',
    items: [
      { ...account, label: 'general.dashboard' },
      { href: '/user/player', label: 'general.player-manage', icon: 'gamepad-2' },
      { href: '/user/closet', label: 'general.my-closet', icon: 'shirt' },
      { href: '/user/notifications', label: 'general.notifications', icon: 'mail' },
      { href: '/user/score-info', label: 'score.rules-title', icon: 'wallet' },
      { href: '/user/reports', label: 'reports.title', icon: 'flag' },
    ],
  },
  {
    label: 'general.account',
    items: [
      { href: '/user/profile', label: 'general.profile', icon: 'user-round' },
      { href: '/user/connections', label: 'general.connections', icon: 'link' },
      applications,
      { href: '/user/verification', label: 'general.verification', icon: 'badge-check' },
      { href: '/user/sharing', label: 'general.sharing', icon: 'share-2' },
    ],
  },
  { label: 'general.explore', items: [library] },
];

export function navigationGroups(scope: string, currentPath: string, isAdmin: boolean, hideAdvanced: boolean) {
  const groups = scope === 'admin' ? adminGroups : [...userGroups];
  if (scope !== 'admin' && isAdmin) groups.push({
    label: 'general.manage',
    items: [{ href: '/admin', icon: 'layout-dashboard', label: 'general.admin-panel' }],
  });
  return groups.map(group => ({
    label: group.label,
    items: group.items.filter(item => item !== applications || !hideAdvanced).map(item => ({
      ...item,
      active: [item.href.split('?')[0], ...(item.paths ?? [])].some(path =>
        currentPath === path || !item.exact && currentPath.startsWith(path + '/')),
    })),
  }));
}
