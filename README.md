# NEXO Balcão

Vendas, estoque, caixa e contas em um aplicativo Windows. A operação do balcão funciona offline e os dados ficam no computador da loja.

[Baixar a versão pública 1.0.15](https://github.com/EduT3/nexo-gestao-comercial/releases/tag/v1.0.15) · [Demonstração web somente leitura](https://nexo-gestao-comercial.vercel.app) · [Compatibilidade Windows](docs/WINDOWS-COMPATIBILITY.md) · [Evidências da candidata 1.0.17](docs/WINDOWS-1.0.17-RC.md) · [Evidências da candidata 1.0.17](docs/WINDOWS-1.0.17-RC.md)

## O que vem na próxima versão

A **1.0.17 é candidata**, não é a versão pública. A galeria usa uma loja fictícia e mostra as mudanças em teste no aplicativo Windows.

- **Início.** Saldo esperado em espécie, vendas confirmadas por meio de pagamento e fila de atenção para vencimentos e estoque zerado.
- **Estoque.** Nome, saldo, preço e ações alinhados. Produto zerado ganha destaque e o filtro continua disponível.
- **Contas e Caixa.** Resumo do dia e acumulado separados. No caixa, valor de abertura e movimentos explicam quanto dinheiro se espera na gaveta.
- **Guard.** Consultas protegidas de Contas têm o botão **Consultar com PIN** em vez de pedirem autorização ao abrir a tela. As operações protegidas continuam exigindo PIN.

![Resumo financeiro do dia com entradas, saídas e vendas detalhadas](docs/assets/windows/contas-r2.png)

<details>
<summary>Estoque e Caixa</summary>

![Tabela de estoque com saldo e preço alinhados](docs/assets/windows/estoque-r2.png)

![Caixa com saldo físico destacado e lista de movimentos](docs/assets/windows/caixa-r2.png)

</details>

## O que o programa faz

- Vendas em dinheiro, Pix, débito ou crédito, com troco, descontos, cancelamentos e histórico.
- Catálogo, compras, entradas, saldos e movimentações de estoque.
- Contas a pagar e a receber, com baixas e estornos.
- Importação de produtos e exportação Excel. A planilha não substitui o backup SQLite.
- Perfis de responsável e operador, tutorial integrado e autorização opcional pelo NEXO Guard.

## Instalação, dados e backup

1. Baixe o instalador da **release pública** acima.
2. No primeiro acesso, informe a loja e o responsável.
3. O banco fica em `%LOCALAPPDATA%\NEXO\nexo.sqlite`, fora da pasta do programa.
4. Use **Gerar backup** e preserve uma cópia fora deste computador. Se o Guard estiver ativo, preserve também `guard.json` e guarde a chave de recuperação em separado.

A versão e o estado dos testes do instalador estão em [Compatibilidade Windows](docs/WINDOWS-COMPATIBILITY.md) · [Evidências da candidata 1.0.17](docs/WINDOWS-1.0.17-RC.md) · [Evidências da candidata 1.0.17](docs/WINDOWS-1.0.17-RC.md). O executável portátil, o instalador NSIS e a atualização dentro do aplicativo são caminhos distintos; aprovação em um não comprova os demais.

### Limites do NEXO Guard

O Guard protege operações selecionadas com PIN. O perfil é escolhido pelo nome na entrada da aplicação. O PIN não impede que alguém com acesso aos arquivos ou administração do Windows altere o sistema. Veja [configuração, recuperação e limites](docs/NEXO-GUARD.md).

## Desenvolvimento

Use Node.js 24. No Windows, use `npm.cmd`:

```powershell
npm.cmd ci
npm.cmd run check
npm.cmd run build:local
```

Para gerar o instalador Windows x64 sem publicar, use `npm.cmd run package:installer`. Não use a base da loja em testes. Consulte o [roteiro de validação](docs/WINDOWS-COMPATIBILITY.md) e a [arquitetura](docs/ARCHITECTURE.md).
