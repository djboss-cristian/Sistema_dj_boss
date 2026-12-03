import { redirect } from 'next/navigation';

/** Endereço antigo: "Repasse" agora se chama "Recebimento". */
export default function RepassesAntigo() {
  redirect('/financeiro/recebimentos');
}
