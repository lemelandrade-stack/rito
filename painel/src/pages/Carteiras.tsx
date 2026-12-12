// Carteiras: área própria de Gestão (pedido da Letícia) — visão geral (lista + criar) e, ao clicar numa carteira,
// a visão integral dela: clientes vinculados, processos, tarefas, documentos e a configuração (equipe/repasses,
// drive, modelos de documentos/timbrado da parceria).
import type { SessaoRito } from '../lib/api';
import { type Carteira } from '../lib/api-carteiras';
import { useState } from 'react';
import { Briefcase } from 'lucide-react';
import { Pagina, Topo } from '../ui/kit';
import { CarteirasDoEscritorio } from '../components/CarteirasDoEscritorio';
import { CarteiraDetalhe } from '../components/CarteiraDetalhe';

export function PaginaCarteiras({ sessao, carteiraInicial }: { sessao: SessaoRito; carteiraInicial?: number | null }) {
  const [aberta, setAberta] = useState<{ id: number } | null>(carteiraInicial ? { id: carteiraInicial } : null);

  if (aberta) {
    return <CarteiraDetalhe sessao={sessao} id={aberta.id} onVoltar={() => setAberta(null)} />;
  }

  return (
    <Pagina>
      <Topo
        linha={<span className="sl-mini-icone"><Briefcase className="w-[15px] h-[15px]" strokeWidth={1.8} /></span>}
        titulo="Carteiras"
        sub="Frentes de trabalho do escritório — a sua, parcerias, Defensoria — e quem recebe o quê do que entra em cada uma."
      />
      <CarteirasDoEscritorio onAbrir={(c: Carteira) => setAberta({ id: c.id })} />
    </Pagina>
  );
}
