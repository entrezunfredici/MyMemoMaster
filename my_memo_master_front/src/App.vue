<template>
  <!-- NO LAYOUT (connexion, inscription… et pages publiques à meta.bare : lien de partage d'une carte) -->
  <div v-if="route?.name?.includes?.('auth') || route?.name === 'register' || route?.name === 'forgot-password' || route?.name === 'reset-password' || route?.meta?.bare">
    <main>
      <RouterView />
    </main>
  </div>
  <!-- DESKTOP LAYOUT -->
  <div v-else-if="!isMobile()" class="flex flex-1 min-h-screen">
    <aside class="flex flex-col items-center justify-center sticky top-0 h-screen mx-2 sm:mx-4 md:mx-6 lg:mx-8">
      <router-link to="/" class="my-6">
        <img src="/logo/logo-full.svg" :alt="VITE_APP_NAME">
      </router-link>
      <nav class="flex flex-col items-center justify-between rounded-xl border-2 border-gray mb-4 p-2 w-20"
        style="height: calc(100% - 9rem);">
        <div class="flex flex-col items-center gap-3 justify-center">
          <router-link to="/" aria-label="Accueil"
            :class="[route?.name && route.name === 'home' ? 'text-light bg-primary' : 'text-primary bg-light', 'p-3 rounded-lg']">
            <HomeIcon class="size-8" />
          </router-link>
          <router-link to="/mindmaps" data-tour="mindmaps" aria-label="Cartes mentales"
            :class="[route?.name && route.name.includes('mindmaps') ? 'text-light bg-primary' : 'text-primary bg-light', 'p-3 rounded-lg']">
            <MindmapIcon class="size-8" />
          </router-link>
          <router-link to="/flashcards" data-tour="flashcards" aria-label="Systèmes de Leitner"
            :class="[route?.name && route.name.includes('flashcards') ? 'text-light bg-primary' : 'text-primary bg-light', 'p-3 rounded-lg']">
            <FlashardIcon class="size-8" />
          </router-link>
          <router-link to="/exercises" data-tour="exercises" aria-label="Exercices"
            :class="[route?.name && route.name.includes('exercises') ? 'text-light bg-primary' : 'text-primary bg-light', 'p-3 rounded-lg']">
            <ExercisesIcon class="size-8" />
          </router-link>
          <router-link to="/classroom" data-tour="classroom" aria-label="Classe"
            :class="[route?.name && route.name.includes('classroom') ? 'text-light bg-primary' : 'text-primary bg-light', 'p-3 rounded-lg']">
            <ClassroomIcon class="size-8" />
          </router-link>
          <router-link v-if="isAdminPlateforme" to="/admin" aria-label="Administration" title="Administration"
            :class="[route?.name === 'admin' ? 'text-light bg-primary' : 'text-primary bg-light', 'p-3 rounded-lg']">
            <ShieldCheckIcon class="size-8" />
          </router-link>
          <router-link v-if="canModerate" to="/moderation" aria-label="Modération" title="Modération"
            :class="[route?.name === 'moderation' ? 'text-light bg-primary' : 'text-primary bg-light', 'p-3 rounded-lg']">
            <ShieldExclamationIcon class="size-8" />
          </router-link>
          <router-link to="/whiteboards" aria-label="Tableaux blancs" title="Tableaux blancs"
            :class="[route?.name && route.name.includes('whiteboard') ? 'text-light bg-primary' : 'text-primary bg-light', 'p-3 rounded-lg']">
            <PresentationChartLineIcon class="size-8" />
          </router-link>
          <router-link to="/calendar" data-tour="calendar" aria-label="Calendrier & rappels"
            :class="[route?.name && route.name.includes('calendar') ? 'text-light bg-primary' : 'text-primary bg-light', 'p-3 rounded-lg']"
            title="Calendrier & rappels">
            <CalendarIcon class="size-8" />
          </router-link>
          <router-link to="/todo" data-tour="todo" aria-label="To-do"
            :class="[route?.name === 'todo' ? 'text-light bg-primary' : 'text-primary bg-light', 'p-3 rounded-lg']"
            title="To-do">
            <CheckCircleIcon class="size-8" />
          </router-link>
          <router-link to="/kpi" data-tour="kpi" aria-label="Ma Progression"
            :class="[route?.name === 'kpi' ? 'text-light bg-primary' : 'text-primary bg-light', 'p-3 rounded-lg']"
            title="Ma Progression">
            <KpiIcon class="size-8" />
          </router-link>
        </div>
        <div class="flex flex-col items-center gap-3 justify-center">
          <button v-if="badgesStore.zen" type="button" aria-label="Désactiver le mode zen"
            title="Mode zen actif : cliquer pour le désactiver et retrouver les badges"
            data-testid="zen-disable" class="text-primary bg-light p-3 rounded-lg" @click="disableZen">
            <SparklesIcon class="size-8" />
          </button>
          <router-link to="/profile" aria-label="Profil"
            :class="[route?.name && route.name.includes('profile') ? 'text-light bg-primary' : 'text-primary bg-light', 'p-3 rounded-lg']">
            <ProfileIcon class="size-8" />
          </router-link>
          <router-link to="/settings" aria-label="Réglages"
            :class="[route?.name && route.name.includes('settings') ? 'text-light bg-primary' : 'text-primary bg-light', 'p-3 rounded-lg']">
            <SettingsIcon class="size-8" />
          </router-link>
        </div>
      </nav>
    </aside>

    <div class="flex-1">
      <header class="mt-20 lg:mt-16 xl:mt-12 mb-3 flex items-start justify-between pr-4">
        <h1 class="text-primary text-[3rem] lg:text-[4rem] xl:text-[4rem] neue-haas-grotesk-b font-bold">{{
          route.meta.title }}</h1>
        <div class="mt-3 flex items-center gap-3">
          <StreakFlame />
          <NotificationBell data-tour="notifications" />
        </div>
      </header>
      <GuidedTourBanner />
      <GuidedRevisionBanner />
      <OnboardingTour />
      <main class="mb-8 mr-4">
        <RouterView />
      </main>
    </div>
  </div>
  <!-- MOBIL LAYOUT -->
  <div v-else-if="isMobile()" class="min-h-screen">
    <header class="m-4 flex items-center justify-between">
      <h1 class="text-primary text-[2rem] neue-haas-grotesk-b font-bold">{{
        route.meta.title }}</h1>
      <div class="flex items-center gap-2">
        <StreakFlame />
        <NotificationBell data-tour="notifications" />
      </div>
    </header>
    <div class="m-4 mb-0">
      <GuidedTourBanner />
      <GuidedRevisionBanner />
      <OnboardingTour />
    </div>
    <main class="m-4 pb-[75px]">
      <RouterView />
    </main>
    <MobileNav />
  </div>
  <BadgeCelebration />
</template>

<script setup>
import { RouterView } from 'vue-router'
import ExercisesIcon from '@/icons/ExercisesIcon.vue'
import FlashardIcon from '@/icons/FlashardIcon.vue'
import MindmapIcon from '@/icons/MindmapIcon.vue'
import ProfileIcon from '@/icons/ProfileIcon.vue'
import SettingsIcon from '@/icons/SettingsIcon.vue'
// import CreditsIcon from '@/icons/CommunityIcon.vue'
import ClassroomIcon from '@/icons/ClassroomIcon.vue'
import KpiIcon from '@/icons/KpiIcon.vue'
import { HomeIcon, CalendarIcon, CheckCircleIcon, ShieldCheckIcon, ShieldExclamationIcon, SparklesIcon, PresentationChartLineIcon } from '@heroicons/vue/24/outline'
import { useBadgesStore } from '@/stores/badges'
import { useRole } from '@/composables/useRole'
import { useRoute } from 'vue-router'
import { VITE_APP_NAME } from '@/config';
import { isMobile } from '@/helpers/functions';
import NotificationBell from '@/components/NotificationBellComponent.vue'
import GuidedTourBanner from '@/components/GuidedTourBannerComponent.vue'
import GuidedRevisionBanner from '@/components/GuidedRevisionBanner.vue'
import OnboardingTour from '@/components/OnboardingTourComponent.vue'
import MobileNav from '@/components/MobileNavComponent.vue'
import BadgeCelebration from '@/components/badges/BadgeCelebration.vue'
import StreakFlame from '@/components/badges/StreakFlame.vue'
import { onBeforeUnmount, onMounted } from 'vue'
import { notif } from '@/helpers/notif.js'
import { useGuidedPresence } from '@/composables/useGuidedPresence'

const route = useRoute()
// Signe de vie du parcours de révision adaptative et pause à la fermeture de la page
useGuidedPresence()
const { isAdminPlateforme, canModerate } = useRole()
const badgesStore = useBadgesStore()

// Sortie du mode zen depuis le menu principal (sinon plus aucun accès aux badges une fois zen activé)
const disableZen = () => badgesStore.updateSettings({ zenMode: false })

const konamiSequence = [
  'ArrowUp',
  'ArrowUp',
  'ArrowDown',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'ArrowLeft',
  'ArrowRight',
  'b',
  'a'
]

let currentIndex = 0

const handleKeydown = (event) => {
  const key = event.key

  if (key === konamiSequence[currentIndex]) {
    currentIndex++

    if (currentIndex === konamiSequence.length) {
      notif.notify('Konami Code Activated!', 'success')
      currentIndex = 0
    }
  } else {
    currentIndex = 0
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeydown)
})

</script>
