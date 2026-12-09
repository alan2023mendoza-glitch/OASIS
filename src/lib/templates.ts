import type { WhatsAppTemplate } from './types'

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
  absence_1: 'Inasistencia día 1',
  absence_2: 'Inasistencia día 2',
  absence_limit: 'Límite de faltas alcanzado',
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
    title: 'Exceso en zona de baño / descanso',
    body:
      'Hola {nombre}, te saludamos de {empresa}. Notamos que llevas {minutos} minutos en la zona de descanso de tu área de {area}. Te pedimos amablemente regresar para cuidar tu jornada y tu equipo. Gracias por tu comprensión.',
    active: true,
    system: true,
    order: 10,
  },
  {
    key: 'perimeter_exit',
    title: 'Salida del perímetro de trabajo',
    body:
      'Hola {nombre}, de {empresa}. En este momento detectamos que estás fuera del perímetro autorizado de tu área de {area}. Si se trata de una gestión de trabajo, avísale a tu supervisor; de lo contrario te esperamos de vuelta para continuar tu jornada. Gracias.',
    active: true,
    system: true,
    order: 20,
  },
  {
    key: 'absence_1',
    title: 'Inasistencia · día 1 (mensaje cálido)',
    body:
      'Hola {nombre}, te escribimos de {empresa} con cariño. Hoy no registramos tu asistencia en {area}. Sabemos que pueden pasar imprevistos: cuídate y, si puedes, cuéntanos cómo estás. Tu lugar y tu familia cuentan con tu esfuerzo. Te esperamos.',
    active: true,
    system: true,
    order: 30,
  },
  {
    key: 'absence_2',
    title: 'Inasistencia · día 2 (ánimo y motivación)',
    body:
      'Hola {nombre}, desde {empresa} pensamos en ti. Llevas {dias_falta} días sin asistir a {area} y no queremos que pierdas tu empleo por una situación pasajera. Si necesitas apoyo o ajustar algo, estamos para escucharte. Anímate a volver, tu equipo te espera.',
    active: true,
    system: true,
    order: 40,
  },
  {
    key: 'absence_limit',
    title: 'Límite de faltas · aviso formal suavizado',
    body:
      'Hola {nombre}, te contactamos de {empresa}. Has alcanzado el límite de {dias_falta} inasistencias registradas en {area}. Queremos conversar contigo con respeto y buscar juntos la mejor decisión. Por favor comunícate con tu supervisor para revisar tu situación.',
    active: true,
    system: true,
    order: 50,
  },
]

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
