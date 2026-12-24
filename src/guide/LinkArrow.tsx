import { ArrowRight, ArrowUpRight } from 'lucide-react'

/** 站內連結用「→」；離開護照（其他四站、LINE、外部網頁）用「↗」。規則見 kiwimu-com 的 five-site-design-system.md。 */
export function LinkArrow({ href, size = 18 }: { href: string; size?: number }) {
  const leavesSite = /^https?:\/\//.test(href) && !href.startsWith('https://passport.kiwimu.com')
  const Icon = leavesSite ? ArrowUpRight : ArrowRight
  return <Icon size={size} aria-hidden="true" />
}
