// The site's demo draws with the plugin's own code: this file only hands it to the page.
import { DECOR, DEFAULT_DECOR, THEME, VERSION, keepsakesOf, nookSvg, stageNameFor, stageOf } from '../hooks/art'
import { SPECIES } from '../hooks/companion'
import { VIEWS } from '../hooks/views'
import { sceneRows, statusLine, questsLine, TERM } from '../hooks/terminal'

;(globalThis as Record<string, unknown>).CQ = {
  DECOR, DEFAULT_DECOR, THEME, VERSION, SPECIES, VIEWS, TERM,
  keepsakesOf, nookSvg, stageNameFor, stageOf, sceneRows, statusLine, questsLine,
}
