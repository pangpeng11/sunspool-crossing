import { start } from './core/Game.js'

const status = document.getElementById('status')
try {
  start(document.querySelector('canvas'), status, document.getElementById('progress'))
} catch (error) {
  status.textContent = 'Could not start Sunspool Crossing. ' + error.message
  console.error(error)
}
