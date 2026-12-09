import type { MemberGender, WhatsAppTemplate } from './types'

export const TEMPLATE_VARIABLES = [
  '{nombre}',
  '{empresa}',
  '{area}',
  '{dias_falta}',
  '{minutos}',
] as const

export type TemplateVariable = (typeof TEMPLATE_VARIABLES)[number]

export const TEMPLATE_LABELS: Record<string, string> = {
  bathroom_overstay: 'Exceso en baño / descanso',
  perimeter_exit: 'Salida del perímetro',
  absence_1: 'Ánimo por inasistencia · día 1',
  absence_2: 'Ánimo por inasistencia · día 2',
  absence_limit: 'Límite de faltas alcanzado',
  dismissal_masculino: 'Despido / cierre de ciclo · masculino',
  dismissal_femenino: 'Despido / cierre de ciclo · femenino',
  dismissal_neutro: 'Despido / cierre de ciclo · neutro',
}

export interface DefaultTemplate {
  key: string
  title: string
  body: string
  active: boolean
  system: boolean
  order: number
}

export const DEFAULT_TEMPLATES: DefaultTemplate[] = [
  {
    key: 'bathroom_overstay',
    title: 'Aviso de exceso de tiempo en baño/descanso',
    body: 'Hola {nombre}, has superado los {minutos} min permitidos en área de descanso en {empresa}. Por favor retoma tu puesto.',
    active: true,
    system: true,
    order: 10,
  },
  {
    key: 'perimeter_exit',
    title: 'Aviso de salida de perímetro',
    body: 'Alerta operativa {empresa}: {nombre}, detectamos salida fuera del radio laboral en horario activo.',
    active: true,
    system: true,
    order: 20,
  },
  {
    key: 'absence_1',
    title: 'Mensaje de ánimo · 1 falta',
    body: 'Hola {nombre}, te extrañamos hoy en {empresa}. Recuerda que tu esfuerzo es el motor de tu familia y valoramos mucho tu trabajo.',
    active: true,
    system: true,
    order: 30,
  },
  {
    key: 'absence_2',
    title: 'Mensaje de ánimo · 2 faltas',
    body: 'Hola {nombre}, te extrañamos estos {dias_falta} días en {empresa}. Recuerda que tu esfuerzo es el motor de tu familia y valoramos mucho tu trabajo. Cuídate y vuelve cuando puedas: tu equipo te espera.',
    active: true,
    system: true,
    order: 40,
  },
  {
    key: 'absence_limit',
    title: 'Límite de faltas · aviso suavizado',
    body: 'Hola {nombre}, te contactamos de {empresa}. Has alcanzado el límite de {dias_falta} inasistencias registradas en {area}. Queremos conversar contigo con respeto y buscar juntos la mejor decisión. Por favor comunícate con tu supervisor para revisar tu situación.',
    active: true,
    system: true,
    order: 50,
  },
  {
    key: 'dismissal_masculino',
    title: 'Notificación de despido · Estimado (masculino)',
    body: 'Estimado {nombre}: te escribimos de {empresa} con respeto y gratitud. Tu ciclo en el área de {area} ha concluido y tu puesto ya no se encuentra disponible. Agradecemos tu tiempo y esfuerzo, y te deseamos el mayor de los éxitos. Tu Certificado Laboral ya fue generado y te lo compartimos adjunto. Las puertas quedan abiertas para una futura oportunidad.',
    active: true,
    system: true,
    order: 60,
  },
  {
    key: 'dismissal_femenino',
    title: 'Notificación de despido · Estimada (femenino)',
    body: 'Estimada {nombre}: te escribimos de {empresa} con respeto y gratitud. Tu ciclo en el área de {area} ha concluido y tu puesto ya no se encuentra disponible. Agradecemos tu tiempo y esfuerzo, y te deseamos el mayor de los éxitos. Tu Certificado Laboral ya fue generado y te lo compartimos adjunto. Las puertas quedan abiertas para una futura oportunidad.',
    active: true,
    system: true,
    order: 70,
  },
  {
    key: 'dismissal_neutro',
    title: 'Notificación de despido · neutro',
    body: 'Hola {nombre}: te escribimos de {empresa} con respeto y gratitud. Tu ciclo en el área de {area} ha concluido y tu puesto ya no se encuentra disponible. Agradecemos tu tiempo y esfuerzo, y te deseamos el mayor de los éxitos. Tu Certificado Laboral ya fue generado y te lo compartimos adjunto. Las puertas quedan abiertas para una futura oportunidad.',
    active: true,
    system: true,
    order: 80,
  },
]

export function dismissalTemplateKey(gender: MemberGender): string {
  return gender === 'masculino' ? 'dismissal_masculino' : gender === 'femenino' ? 'dismissal_femenino' : 'dismissal_neutro'
}

/** Plantillas efectivas: las guardadas ganan; las que falten se precargan con el modelo. */
export function effectiveTemplates(saved: WhatsAppTemplate[], companyId: string): WhatsAppTemplate[] {
  const byKey = new Map(saved.map((template) => [template.key, template]))
  const now = Date.now()
  return DEFAULT_TEMPLATES.map((def) => byKey.get(def.key) ?? templateToDoc(companyId, def, now)).concat(
    saved.filter((template) => !DEFAULT_TEMPLATES.some((def) => def.key === template.key)),
  )
}

export function renderTemplate(
  body: string,
  vars: {
    nombre?: string
    empresa?: string
    area?: string
    dias_falta?: string | number
    minutos?: string | number
  },
): string {
  return body
    .split('{nombre}')
    .join(vars.nombre ?? 'colaborador')
    .split('{empresa}')
    .join(vars.empresa ?? 'la empresa')
    .split('{area}')
    .join(vars.area ?? 'tu área')
    .split('{dias_falta}')
    .join(String(vars.dias_falta ?? '0'))
    .split('{minutos}')
    .join(String(vars.minutos ?? '0'))
}

export function templateToDoc(
  companyId: string,
  template: DefaultTemplate,
  now = Date.now(),
): WhatsAppTemplate {
  return {
    id: template.key,
    companyId,
    key: template.key,
    title: template.title,
    body: template.body,
    active: template.active,
    system: template.system,
    order: template.order,
    createdAt: now,
    updatedAt: now,
  }
}

export function defaultTemplateDocs(companyId: string, now = Date.now()): WhatsAppTemplate[] {
  return DEFAULT_TEMPLATES.map((template) => templateToDoc(companyId, template, now))
}
