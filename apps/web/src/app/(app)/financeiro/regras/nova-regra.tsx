'use client';
import { useState } from 'react';
import { Campo, Escolha, Formulario } from '@/components/formulario';
import { criarRegraAcao } from './acoes';

type Cat = { id: string; nome: string; subcategorias: { id: string; nome: string }[] };

/** Texto + categoria (+ subcategoria da categoria escolhida). */
export function NovaRegra({ escopo, categorias }: { escopo: 'pj' | 'pf'; categorias: Cat[] }) {
  const [categoriaId, setCategoriaId] = useState('');
  const subs = categorias.find((c) => c.id === categoriaId)?.subcategorias ?? [];
  return (
    <Formulario acao={criarRegraAcao} rotulo="Criar regra" className="grid min-w-0 gap-3" classeBotao="whitespace-normal">
      <input type="hidden" name="escopo" value={escopo} />
      <Campo
        rotulo="Quando a descrição tiver o texto"
        nome="texto"
        required
        maxLength={100}
        placeholder="Ex.: ipiranga"
        ajuda="Sem diferença de maiúsculas e acentos. Se mais de uma regra servir, vale a de texto mais longo."
      />
      <Escolha
        rotulo="Usar a categoria"
        nome="categoriaId"
        required
        value={categoriaId}
        onChange={(e) => setCategoriaId(e.target.value)}
        opcoes={[{ valor: '', texto: 'Escolha a categoria' }, ...categorias.map((c) => ({ valor: c.id, texto: c.nome }))]}
      />
      {subs.length > 0 && (
        <Escolha
          key={categoriaId}
          rotulo="Subcategoria (opcional)"
          nome="subcategoriaId"
          opcoes={[{ valor: '', texto: 'Nenhuma' }, ...subs.map((s) => ({ valor: s.id, texto: s.nome }))]}
        />
      )}
    </Formulario>
  );
}
