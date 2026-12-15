<img src="https://github.com/EduT3/nexo-gestao-comercial/raw/v1.0.15/public/nexo-icon.png" width="64" alt="Logo do NEXO">

# NEXO Balcão

**Vendas, estoque, caixa e contas no mesmo lugar.** Feito para lojas que precisam operar no Windows mesmo sem internet. Os dados do balcão ficam no computador da loja.

**[⬇️ Baixar para Windows](https://github.com/EduT3/nexo-gestao-comercial/releases/tag/v1.0.18)** · **[▶ Ver demonstração](https://nexo-gestao-comercial.vercel.app)** · **[❔ Tirar dúvidas](#perguntas-frequentes)**

> [!NOTE]
> A versão estável é a **1.0.18**. Se já usa o NEXO instalado, abra **Configurações → Verificar atualização**. A demonstração web usa dados fictícios, não permite gravações e mostra uma interface diferente da versão Windows.

## Por onde quer começar?

| Quero… | Caminho |
| :--- | :--- |
| Instalar e abrir minha loja | [Primeiros passos](#primeiros-passos) |
| Ver como é vender ou fechar o caixa | [Tour do balcão](#tour-do-balcão) |
| Atualizar sem perder os dados | [Atualizar e fazer backup](#atualizar-e-fazer-backup) |
| Ver o que mudou | [Novidades da 1.0.18](#novidades-da-1018) |

## Primeiros passos

1. Abra a [release pública 1.0.18](https://github.com/EduT3/nexo-gestao-comercial/releases/tag/v1.0.18) e, em **Assets**, baixe `NEXO-Setup-1.0.18.exe`.
2. Execute o instalador no Windows x64 e abra **NEXO**. Você não precisa instalar Node.js, Docker nem um banco de dados.
3. No primeiro acesso, informe o nome da loja e o do responsável. Para começar a vender, cadastre um produto e abra o caixa.
4. Se travar em alguma etapa, abra **Ajuda e tutorial** dentro do NEXO.

O instalador público não tem assinatura digital. Se o Windows mostrar um aviso, confira se o arquivo veio da release oficial. Não desative as proteções do Windows.

## Tour do balcão

Abra uma situação para ver como ela funciona:

<details>
<summary>🧾 Quero registrar uma venda</summary>

Em **Vender**, busque o produto, informe a quantidade e escolha dinheiro, Pix, débito ou crédito. Confira o total antes de concluir. O NEXO atualiza o estoque e registra a venda no histórico.

![Frente de vendas com busca de produto, itens e formas de pagamento](https://github.com/EduT3/nexo-gestao-comercial/raw/v1.0.15/docs/assets/windows/vendas.png)

</details>

<details>
<summary>📦 Quero saber o que ainda tenho em estoque</summary>

Consulte o saldo e o histórico em **Estoque**. Ao receber uma compra, confira os itens e as quantidades antes de confirmar a entrada. Você também pode importar produtos de uma planilha pelo modelo do app.

![Tela de estoque e ações de movimentação](https://github.com/EduT3/nexo-gestao-comercial/raw/v1.0.15/docs/assets/windows/estoque.png)

</details>

<details>
<summary>💵 Quero conferir se a gaveta bate com o caixa</summary>

**Exemplo fictício:** você abriu com R$ 50, vendeu R$ 80 em dinheiro e R$ 120 no Pix e retirou R$ 30 da gaveta. Quanto deve haver em espécie?

<details>
<summary>Ver a resposta</summary>

**R$ 100 em espécie**: R$ 50 de abertura + R$ 80 das vendas em dinheiro − R$ 30 de sangria. Os R$ 120 do Pix entram nas vendas, mas não na gaveta.

</details>

</details>

<details>
<summary>📅 Quero organizar contas a pagar e a receber</summary>

Use **Contas** para consultar vencimentos e valores em aberto. Registre a baixa quando pagar ou receber e use os filtros para reencontrar os lançamentos.

</details>

## Atualizar e fazer backup

> [!TIP]
> Antes de atualizar ou trocar de computador, use **Gerar backup** e guarde uma cópia em outro dispositivo. Exportar Excel **não** substitui o backup.

- **Atualizar o NEXO instalado:** abra **Configurações → Verificar atualização**. Ao instalar uma atualização, encerre as operações em andamento.
- **Trocar de computador:** gere o backup no NEXO antigo e restaure-o no programa novo. Se usa o Guard, preserve também o arquivo `guard.json` e guarde a chave de recuperação separadamente. [Como funciona o NEXO Guard](https://github.com/EduT3/nexo-gestao-comercial/blob/v1.0.15/docs/NEXO-GUARD.md).
- **Onde ficam os dados:** o banco da instalação padrão fica em `%LOCALAPPDATA%\NEXO\nexo.sqlite`, separado dos arquivos do programa. Não apague essa pasta para atualizar.

## Perguntas frequentes

<details>
<summary>Preciso de internet? Posso usar em dois computadores?</summary>

A operação normal funciona offline. Baixar e consultar atualizações precisa de internet. Instalações em computadores diferentes não sincronizam os dados entre si.

</details>

<details>
<summary>O NEXO emite nota fiscal ou concilia o banco?</summary>

Não. O NEXO organiza vendas e rotinas internas do balcão, mas não substitui um emissor fiscal nem integra a conta bancária.

</details>

<details>
<summary>Por que o NEXO pede PIN?</summary>

O **NEXO Guard** é opcional. Quando ativo, pede PIN nas ações que o responsável escolheu proteger. Se esquecer o PIN, use a chave de recuperação. O Guard não substitui a proteção da sua conta do Windows.

</details>

## Novidades da 1.0.18

- **Caixa:** 50 movimentos por página sem mudar o saldo total. Voltar de outra aba mantém o rascunho do mesmo caixa, e a coluna **Valor** cabe na janela compacta.
- **Início:** os atalhos da fila de atenção já abrem a lista de estoque zerado, contas vencidas ou que vencem hoje.

<details>
<summary>👀 Ver uma tela do aplicativo Windows</summary>

Capturas do aplicativo Windows com dados fictícios.

![Contas com o resumo do dia e o acumulado separados](https://github.com/EduT3/nexo-gestao-comercial/raw/release/nexo-1.0.17/docs/assets/windows/contas-r2.png)


</details>

[Notas e testes da 1.0.18](https://github.com/EduT3/nexo-gestao-comercial/releases/tag/v1.0.18) · [Todas as versões](https://github.com/EduT3/nexo-gestao-comercial/releases)

<details>
<summary>🛠️ Documentação técnica e desenvolvimento</summary>

- [Compatibilidade Windows](https://github.com/EduT3/nexo-gestao-comercial/blob/v1.0.15/docs/WINDOWS-COMPATIBILITY.md)
- [Arquitetura](https://github.com/EduT3/nexo-gestao-comercial/blob/v1.0.15/docs/ARCHITECTURE.md)
- [Histórico e estado do projeto](docs/STATUS.md)

Use Node.js 24 para desenvolver o aplicativo. Confira os comandos do `package.json` da versão que estiver usando e rode testes com dados fictícios, nunca com o banco da loja.

</details>
