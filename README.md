# Cai Dentro: salas de truco e sinuca

Telas novas das salas, com as fotos, as artes e o código.

## Prévia

### Truco Paulista

| Branco | Preto |
|---|---|
| ![Truco Paulista, tema branco](1%20Telas/1%20Truco%20Paulista%20-%20computador%20-%20branco.png) | ![Truco Paulista, tema preto](1%20Telas/1%20Truco%20Paulista%20-%20computador%20-%20preto.png) |

### Truco Mineiro

| Branco | Preto |
|---|---|
| ![Truco Mineiro, tema branco](1%20Telas/2%20Truco%20Mineiro%20-%20computador%20-%20branco.png) | ![Truco Mineiro, tema preto](1%20Telas/2%20Truco%20Mineiro%20-%20computador%20-%20preto.png) |

### Sinuca Bola 8

| Branco | Preto |
|---|---|
| ![Sinuca Bola 8, tema branco](1%20Telas/3%20Sinuca%20Bola%208%20-%20computador%20-%20branco.png) | ![Sinuca Bola 8, tema preto](1%20Telas/3%20Sinuca%20Bola%208%20-%20computador%20-%20preto.png) |

### Sinuca Bola 9

| Branco | Preto |
|---|---|
| ![Sinuca Bola 9, tema branco](1%20Telas/4%20Sinuca%20Bola%209%20-%20computador%20-%20branco.png) | ![Sinuca Bola 9, tema preto](1%20Telas/4%20Sinuca%20Bola%209%20-%20computador%20-%20preto.png) |

### Sinuca Brasileira

| Branco | Preto |
|---|---|
| ![Sinuca Brasileira, tema branco](1%20Telas/5%20Sinuca%20Brasileira%20-%20computador%20-%20branco.png) | ![Sinuca Brasileira, tema preto](1%20Telas/5%20Sinuca%20Brasileira%20-%20computador%20-%20preto.png) |

As versões de celular e os estados da fila estão na pasta `1 Telas`.

## Para o dev

```text
O QUE TEM AQUI
1 Telas    22 imagens: as 5 modalidades, no computador e no celular, nos temas branco e preto,
           mais 2 estados (alguém esperando e você na fila).
2 Artes    Imagens soltas com fundo transparente: faixas de cima, tacos, cartas e a ficha da marca.
3 Codigo   Os 4 arquivos que mudaram, já prontos, as imagens no lugar certo e o mudancas.patch.

COMO APLICAR
O código parte do commit 0fdf60f da branch main. Com o projeto nesse commit:
  - copie o conteúdo de "3 Codigo" por cima do projeto (menos o mudancas.patch); ou
  - rode "git apply mudancas.patch" e copie só a pasta public/img.
Se o projeto já andou depois desse commit, use o patch, para não perder o que mudou.
Depois reinicie o servidor: imagem nova só é servida se estiver na lista ARQUIVOS de src/servidor.js
(já incluída aqui). O projeto não tem dependências; os testes rodam com "node --test".

ONDE ESTÁ CADA COISA
  public/app.js       bilhete()        monta o cartão da sala
                      desenharMesas()  monta a tela, os filtros e a faixa de cima
  public/estilo.css   blocos no fim do arquivo: .bilhete, .b-*, .cor1 a .cor4, .faixa-salas, .leque
  public/index.html   #faixa, #faixa-leque e o desenho i-par (cartas do cartão)
  src/servidor.js     lista ARQUIVOS

MEDIDAS E CORES
  Iniciante      #76808c > #636c78
  Intermediária  #ff7414 > #f75f00
  Alta           #d42f3b > #b91f2c
  Lendária       #e2b03e > #b57f1c
  Base do cartão #d94a00 > #a93600 (igual em todas)   Fonte: Figtree
  3 cartões por linha; 1 por linha até 760 px de largura.

REGRAS DA TELA
  - O cartão inteiro é o botão de entrar. Clicar de novo na sala em que você está sai da fila.
  - Estados: normal (nº de jogadores), "1 esperando · Jogar", "Na fila 0:00 · Sair", "Faltam fichas".
  - Cada sala fica sempre no mesmo lugar; a que tem gente esperando só acende.
  - Entrada, taxa e nº de jogadores vêm do servidor. Não escrever valor fixo na tela.
  - Os valores são em fichas fictícias: usar a ficha da marca, nunca "R$".
```
