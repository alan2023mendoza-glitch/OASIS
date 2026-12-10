import type { Company, Member } from './types'
import { formatDate, formatMinutes } from './utils'
import { safeMillis } from './dateUtils'

export function laboredTime(member: Member, endAt?: number | null): string {
  const start = safeMillis(member.joinedAt || member.createdAt) ?? Date.now()
  const end = safeMillis(endAt ?? member.terminatedAt) ?? Date.now()
  const diff = Math.max(0, end - start)
  const days = Math.floor(diff / 86400000)
  const months = Math.floor(days / 30.44)
  const years = Math.floor(months / 12)
  const restMonths = months % 12
  const restDays = days - Math.floor(months * 30.44)
  const parts: string[] = []
  if (years > 0) parts.push(`${years} ${years === 1 ? 'año' : 'años'}`)
  if (restMonths > 0) parts.push(`${restMonths} ${restMonths === 1 ? 'mes' : 'meses'}`)
  if (restDays > 0 || parts.length === 0) parts.push(`${Math.max(restDays, 0)} ${restDays === 1 ? 'día' : 'días'}`)
  return `${parts.join(', ')} (${days} días)`
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export function certificateText(
  member: Member,
  company: Company,
  areaName: string,
  opts?: { effectiveMinutes?: number; endAt?: number | null },
): string {
  const end = opts?.endAt ?? member.terminatedAt ?? Date.now()
  const effective = opts?.effectiveMinutes != null ? ` Tiempo efectivo registrado: ${formatMinutes(opts.effectiveMinutes)}.` : ''
  return [
    `CERTIFICADO DE TRABAJO — ${company.name}`,
    '',
    `Se certifica que ${member.name}${member.cedula ? `, con documento N.º ${member.cedula}` : ''}${member.email ? ` (${member.email})` : ''} prestó servicios en ${company.name}${areaName ? `, área de ${areaName}` : ''}${member.cargo ? `, en el cargo de ${member.cargo}` : ''}.`,
    `Tiempo laborado: desde el ${formatDate(member.joinedAt || member.createdAt)} hasta el ${formatDate(end)} — ${laboredTime(member, end)}.${effective}`,
    member.terminatedAt
      ? `La relación laboral finalizó el ${formatDate(member.terminatedAt)}.`
      : 'La relación laboral se encuentra vigente a la fecha de emisión.',
    '',
    `${company.name} · ${company.address || ''} · ${company.contactEmail}`,
    `Emitido el ${formatDate(Date.now())}.`,
  ].join('\n')
}

/** Abre el certificado en una ventana imprimible (Guardar como PDF desde el diálogo). */
export function printCertificate(
  member: Member,
  company: Company,
  areaName: string,
  opts?: { effectiveMinutes?: number; endAt?: number | null },
): boolean {
  const title = `Certificado Laboral — ${member.name}`
  const end = opts?.endAt ?? member.terminatedAt ?? Date.now()
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
<style>body{font-family:Georgia,serif;color:#14171c;margin:48px;line-height:1.7}h1{font-size:22px;letter-spacing:.08em;text-transform:uppercase;border-bottom:3px solid #10b981;padding-bottom:12px}.meta{color:#5f6673;font-size:13px}strong{color:#0d0f12}.firm{margin-top:64px}.line{border-top:1px solid #14171c;width:280px;margin-top:48px;padding-top:8px;font-size:13px;color:#5f6673}@media print{body{margin:24px}}</style></head>
<body><h1>Certificado de trabajo</h1>
<p class="meta">${escapeHtml(company.name)} · ${escapeHtml(company.address || '')} · ${escapeHtml(company.contactEmail)}</p>
<p>Se certifica que <strong>${escapeHtml(member.name)}</strong>${member.cedula ? `, titular del documento N.º <strong>${escapeHtml(member.cedula)}</strong>` : ''}${member.email ? `, correo <strong>${escapeHtml(member.email)}</strong>` : ''} prestó servicios en <strong>${escapeHtml(company.name)}</strong>${areaName ? `, área de <strong>${escapeHtml(areaName)}</strong>` : ''}${member.cargo ? `, desempeñando el cargo de <strong>${escapeHtml(member.cargo)}</strong>` : ''}.</p>
<p><strong>Tiempo laborado:</strong> desde el ${escapeHtml(formatDate(member.joinedAt || member.createdAt))} hasta el ${escapeHtml(formatDate(end))} — <strong>${escapeHtml(laboredTime(member, end))}</strong>.</p>
${opts?.effectiveMinutes != null ? `<p><strong>Tiempo efectivo registrado:</strong> ${escapeHtml(formatMinutes(opts.effectiveMinutes))}.</p>` : ''}
<p>${member.terminatedAt ? `La relación laboral finalizó el ${escapeHtml(formatDate(member.terminatedAt))}.` : 'La relación laboral se encuentra vigente a la fecha de emisión.'}</p>
<div class="firm"><div class="line">${escapeHtml(company.name)}<br>Firma y sello de la empresa</div></div>
<p class="meta">Emitido el ${escapeHtml(formatDate(Date.now()))} · Oasis de Mi Camello</p>
<script>window.onload=function(){setTimeout(function(){window.print()},250)}</script>
</body></html>`
  const win = window.open('', '_blank', 'noopener,width=900,height=700')
  if (!win) return false
  win.document.write(html)
  win.document.close()
  return true
}

/** Descarga el certificado como archivo .txt listo para adjuntar por WhatsApp/correo. */
export function downloadCertificate(
  member: Member,
  company: Company,
  areaName: string,
  opts?: { effectiveMinutes?: number; endAt?: number | null },
): void {
  const blob = new Blob([certificateText(member, company, areaName, opts)], { type: 'text/plain;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `certificado-laboral-${member.name.replace(/\s+/g, '-').toLowerCase()}.txt`
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}
