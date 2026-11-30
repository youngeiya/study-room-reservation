import 'vuetify/styles'
import { createVuetify } from 'vuetify'
import * as components from 'vuetify/components'
import * as directives from 'vuetify/directives'
import { aliases, mdi } from 'vuetify/iconsets/mdi-svg'
import { ko } from 'vuetify/locale'

// Material Design 기반 UI 라이브러리(Vuetify). React 의 MUI 와 같은 디자인 시스템을 Vue 용으로 만든 것이다.
// 아이콘은 글꼴 파일 대신 SVG 경로(@mdi/js)를 써서 외부 요청 없이 동작한다.
//
// 모양: 옅은 파란 배경 위에 흰 카드, 파란 포인트, 둥근 모서리.
export default createVuetify({
  components,
  directives,
  locale: { locale: 'ko', fallback: 'en', messages: { ko } },
  icons: { defaultSet: 'mdi', aliases, sets: { mdi } },
  theme: {
    defaultTheme: 'light',
    themes: {
      light: {
        colors: {
          primary: '#2563EB', // 파랑 (버튼·강조)
          secondary: '#64748B',
          background: '#F4F7FD',
          surface: '#FFFFFF',
          // 상태 색
          success: '#16A34A',
          warning: '#D97706',
          error: '#DC2626',
          info: '#2563EB',
        },
      },
    },
  },
  defaults: {
    VCard: { rounded: 'xl', elevation: 0 },
    VBtn: { rounded: 'lg', elevation: 0 },
    VChip: { rounded: 'pill' },
    VTextField: { variant: 'outlined', density: 'comfortable', rounded: 'lg' },
    VSelect: { variant: 'outlined', density: 'comfortable', rounded: 'lg' },
    VTextarea: { variant: 'outlined', rounded: 'lg' },
  },
})
