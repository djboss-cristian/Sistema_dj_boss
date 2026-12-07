'use client';
import { useState } from 'react';
import { valorParaCampo } from '@/lib/formatar';

/**
 * Campos de "Escalar alguém": usuário do sistema, pessoa cadastrada ou nome livre; a função;
 * e o valor (só para quem lança no Financeiro), sugerido pelo valor padrão da função.
 */
export function CamposEquipe({
  usuarios,
  pessoas,
  funcoes,
  mostrarValor,
}: {
  usuarios: { id: string; nome: string }[];
  pessoas: { id: string; nome: string; funcao: string | null }[];
  funcoes: { nome: string; valorPadraoCentavos: number | null }[];
  mostrarValor: boolean;
}) {
  const [quem, setQuem] = useState('');
  const [funcao, setFuncao] = useState('');
  const [valor, setValor] = useState('');
  const [valorMexido, setValorMexido] = useState(false);

  const padraoDe = (nome: string) => funcoes.find((f) => f.nome.toLowerCase() === nome.trim().toLowerCase())?.valorPadraoCentavos ?? null;
  const trocarFuncao = (nome: string) => {
    setFuncao(nome);
    if (!valorMexido) setValor(valorParaCampo(padraoDe(nome)));
  };
  const trocarQuem = (v: string) => {
    setQuem(v);
    const p = v.startsWith('p:') ? pessoas.find((x) => x.id === v.slice(2)) : undefined;
    if (p?.funcao) trocarFuncao(p.funcao);
  };
  const sugerido = padraoDe(funcao);

  return (
    <>
      <label className="block">
        <span className="rotulo">Quem</span>
        <select name="quem" className="campo" value={quem} onChange={(e) => trocarQuem(e.target.value)}>
          <option value="">Outra pessoa (digitar nome)</option>
          {pessoas.length > 0 && (
            <optgroup label="Pessoas cadastradas">
              {pessoas.map((p) => (
                <option key={p.id} value={`p:${p.id}`}>
                  {p.nome}
                  {p.funcao ? ` · ${p.funcao}` : ''}
                </option>
              ))}
            </optgroup>
          )}
          {usuarios.length > 0 && (
            <optgroup label="Com acesso ao sistema">
              {usuarios.map((u) => (
                <option key={u.id} value={`u:${u.id}`}>
                  {u.nome}
                </option>
              ))}
            </optgroup>
          )}
        </select>
        <span className="ajuda mt-1 block">Quem tem acesso vê este show na agenda dela.</span>
      </label>
      {quem === '' ? <CampoTexto rotulo="Nome" nome="nome" required placeholder="Ex.: Ana Exemplo" /> : <span className="hidden sm:block" />}
      <label className="block">
        <span className="rotulo">Função</span>
        <input
          name="funcao"
          className="campo"
          required
          list="funcoes-equipe"
          value={funcao}
          onChange={(e) => trocarFuncao(e.target.value)}
          placeholder="Ex.: Iluminador, roadie, motorista"
        />
        <datalist id="funcoes-equipe">
          {funcoes.map((f) => (
            <option key={f.nome} value={f.nome} />
          ))}
        </datalist>
      </label>
      {mostrarValor && (
        <label className="block">
          <span className="rotulo">Valor (R$)</span>
          <input
            name="valor"
            className="campo"
            inputMode="decimal"
            value={valor}
            onChange={(e) => {
              setValor(e.target.value);
              setValorMexido(true);
            }}
            placeholder="0,00"
          />
          <span className="ajuda mt-1 block">
            {sugerido != null ? `Valor padrão da função: R$ ${valorParaCampo(sugerido)}. ` : ''}
            Com valor, entra uma despesa prevista no show, no pix, para a data do show.
          </span>
        </label>
      )}
    </>
  );
}

function CampoTexto({ rotulo, nome, ...props }: { rotulo: string; nome: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="block">
      <span className="rotulo">{rotulo}</span>
      <input name={nome} className="campo" {...props} />
    </label>
  );
}
