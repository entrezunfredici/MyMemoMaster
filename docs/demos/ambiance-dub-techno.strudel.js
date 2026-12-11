// Ambiance sonore des vidéos de démo : dub techno (≈ 118 BPM), sobre, sans mélodie marquée, pour passer sous la voix.
// À coller dans https://strudel.cc (bouton « play », Ctrl+Entrée) puis enregistrer la sortie audio.
// NON ÉCOUTÉ par l'agent qui l'a écrit : régler le mixage (gain), le tempo et les sons à l'oreille.
// Pour un fond plus discret : baisser les gain, ou commenter la ligne « hats » et « claps ».

setcps(118 / 60 / 4)

// Pulsation : grosse caisse sur chaque temps, très sourde
$: s("bd*4").bank("RolandTR909").lpf(220).gain(0.8)

// Contretemps : charleston ouvert, filtré (le rythme caractéristique de la dub techno)
$: s("~ hh:2").bank("RolandTR909").hpf(6000).gain(0.28).room(0.3)

// Claquement lointain, un temps sur deux, noyé dans la réverbération
$: s("~ cp ~ ~").bank("RolandTR909").gain(0.18).room(0.9).size(0.9).delay(0.4).delaytime(0.375).delayfeedback(0.6)

// Basse : une note par mesure, filtre qui respire lentement
$: note("<c1 c1 ab0 bb0>")
  .s("sawtooth")
  .lpf(sine.range(120, 320).slow(16))
  .gain(0.45)
  .attack(0.01)
  .release(0.4)

// Accords dub : touches courtes, longue répétition (delay) et réverbération ; c'est eux qui font l'ambiance
$: note("<[c3,eb3,g3,bb3] [c3,eb3,g3,bb3] [ab2,c3,eb3,g3] [bb2,d3,f3,ab3]>")
  .struct("~ x ~ ~ ~ ~ x ~")
  .s("sawtooth")
  .lpf(sine.range(500, 1400).slow(24))
  .attack(0.005)
  .release(0.25)
  .delay(0.7)
  .delaytime(0.375)
  .delayfeedback(0.72)
  .room(0.8)
  .size(0.9)
  .gain(0.22)

// Texture : souffle de fond, à peine audible
$: s("pink").lpf(sine.range(400, 1200).slow(32)).gain(0.04)
