import type { MemberGender } from './types'
import { renderTemplate } from './templates'

interface TerminationVariant {
  id: string
  greeting: string
  body: string
}

const VARIANTS: Record<MemberGender, TerminationVariant[]> = {
  masculino: [
    {
      id: 'm-1',
      greeting: 'Estimado',
      body:
        'Queremos informarte con respeto que, al haberse alcanzado el límite de inasistencias acordado, tu puesto de trabajo en el área de {area} de {empresa} ya no se encuentra disponible. Agradecemos sinceramente tu tiempo y dedicación, y te deseamos el mejor de los éxitos en tus próximos pasos. Las puertas quedan abiertas para una futura oportunidad.',
    },
    {
      id: 'm-2',
      greeting: 'Hola',
      body:
        'Te escribimos de {empresa} para comunicarte, con transparencia y sin juicios, que por el límite de faltas alcanzado el puesto en {area} ya no está disponible. Valoramos el esfuerzo que brindaste y confiamos en que vendrán nuevas oportunidades para ti. Gracias por haber formado parte de nuestro equipo.',
    },
    {
      id: 'm-3',
      greeting: 'Apreciado',
      body:
        'Después de revisar tu proceso en {empresa}, te informamos con calidez que, debido al límite de inasistencias, la posición en {area} ya no se encuentra disponible. Reconocemos tu paso por el equipo y te deseamos calma y éxito en lo que emprendas. Gracias por tu comprensión y por tu trabajo.',
    },
  ],
  femenino: [
    {
      id: 'f-1',
      greeting: 'Estimada',
      body:
        'Queremos informarte con respeto que, al haberse alcanzado el límite de inasistencias acordado, tu puesto de trabajo en el área de {area} de {empresa} ya no se encuentra disponible. Agradecemos sinceramente tu tiempo y dedicación, y te deseamos el mejor de los éxitos en tus próximos pasos. Las puertas quedan abiertas para una futura oportunidad.',
    },
    {
      id: 'f-2',
      greeting: 'Hola',
      body:
        'Te escribimos de {empresa} para comunicarte, con transparencia y sin juicios, que por el límite de faltas alcanzado el puesto en {area} ya no está disponible. Valoramos el esfuerzo que brindaste y confiamos en que vendrán nuevas oportunidades para ti. Gracias por haber formado parte de nuestro equipo.',
    },
    {
      id: 'f-3',
      greeting: 'Apreciada',
      body:
        'Después de revisar tu proceso en {empresa}, te informamos con calidez que, debido al límite de inasistencias, la posición en {area} ya no se encuentra disponible. Reconocemos tu paso por el equipo y te deseamos calma y éxito en lo que emprendas. Gracias por tu comprensión y por tu trabajo.',
    },
  ],
  neutro: [
    {
      id: 'n-1',
      greeting: 'Hola',
      body:
        'Te informamos con respeto que, al haberse alcanzado el límite de inasistencias acordado, tu puesto en el área de {area} de {empresa} ya no se encuentra disponible. Agradecemos tu tiempo y dedicación, y te deseamos éxito en los caminos que vienen. Quedan abiertas las puertas para una futura oportunidad.',
    },
    {
      id: 'n-2',
      greeting: 'Hola',
      body:
        'Desde {empresa} queremos comunicarte, con transparencia y sin juicios, que por el límite de faltas alcanzado el puesto en {area} ya no está disponible. Reconocemos tu esfuerzo y confiamos en que vendrán nuevas oportunidades. Gracias por haber compartido este tiempo con el equipo.',
    },
    {
      id: 'n-3',
      greeting: 'Hola',
      body:
        'Tras revisar el proceso en {empresa}, te compartimos con calidez que, debido al límite de inasistencias, la posición en {area} ya no se encuentra disponible. Valoramos tu paso por el equipo y te deseamos calma y éxito en lo que emprendas. Gracias por tu comprensión.',
    },
  ],
}

export function buildTerminationMessage(params: {
  name: string
  company: string
  area: string
  gender: MemberGender
  variantSeed?: number
}): { message: string; variantId: string; gender: MemberGender } {
  const gender: MemberGender = params.gender in VARIANTS ? params.gender : 'neutro'
  const variants = VARIANTS[gender]
  const seed = params.variantSeed ?? Math.floor(Math.random() * variants.length)
  const variant = variants[Math.abs(seed) % variants.length]
  const body = renderTemplate(variant.body, {
    nombre: params.name,
    empresa: params.company,
    area: params.area,
  })
  return {
    message: `${variant.greeting} ${params.name}: ${body} Tu Certificado Laboral ya fue generado y te lo compartimos adjunto.`,
    variantId: variant.id,
    gender,
  }
}

export function terminationVariantsFor(gender: MemberGender): TerminationVariant[] {
  return VARIANTS[gender] ?? VARIANTS.neutro
}
