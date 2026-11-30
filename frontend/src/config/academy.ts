// 자리잡 관(건물) 정보 (이용 안내 · 오시는 길). 안내 내용을 바꾸려면 이 파일만 고치면 된다.
// ※ 이름·주소는 시연용으로 임의로 만든 가상의 정보이며, 실제 장소와 관계없다.

import type { HallCode } from '@/api/types'

export interface Hall {
  /** 서버가 쓰는 관 코드 (자습실의 hall 값). 서버의 HALL_CODES 와 같아야 한다. */
  code: HallCode
  /** 짧은 이름 (탭·배지에 표시) */
  short: string
  /** 정식 이름 */
  name: string
  address: string
  /** 건물·층 등 위치 설명 (선택) */
  detail?: string
  /** 운영 시간 "HH:MM~HH:MM" (매일). "00:00~24:00" 이면 24시간 운영. 모르면 null */
  hours: string | null
}

export const HALLS: Hall[] = [
  {
    code: 'MAIN',
    short: '본관',
    name: '자리잡 본관',
    address: '서울특별시 가상구 배움로 12',
    detail: '배움빌딩 3~5층',
    hours: '00:00~24:00',
  },
  {
    code: 'ANNEX',
    short: '별관',
    name: '자리잡 별관',
    address: '서울특별시 가상구 배움로 18',
    detail: '나눔빌딩 2층',
    hours: '00:00~24:00',
  },
  {
    code: 'EAST',
    short: '동관',
    name: '자리잡 동관',
    address: '서울특별시 가상구 동녘길 7',
    detail: '새벽타워 6층',
    hours: '00:00~24:00',
  },
  {
    code: 'WEST',
    short: '서관',
    name: '자리잡 서관',
    address: '서울특별시 가상구 서녘길 25',
    detail: '노을빌딩 4층',
    hours: '00:00~24:00',
  },
]

/** 코드로 관을 찾는다. 모르는 코드면 undefined */
export const hallOf = (code: HallCode | null | undefined) => HALLS.find((h) => h.code === code)

export const INTRO =
  '자리잡은 본관·별관·동관·서관 4개 관의 자습실을 한곳에서 예약하는 서비스입니다. 관별 자습실의 정원을 확인하고 방문 시간을 미리 신청할 수 있어요.'
