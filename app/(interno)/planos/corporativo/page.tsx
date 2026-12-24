import TelaCorporativo from './TelaCorporativo'

// ?proposta=id → o cliente vê e paga a proposta dele; sem id → administrador do Axioma cria e acompanha propostas.
export default async function Page({ searchParams }: { searchParams: Promise<{ [k: string]: string | string[] | undefined }> }) {
  const { proposta } = await searchParams
  return <TelaCorporativo propostaId={typeof proposta === 'string' ? proposta : null} />
}
