import { sleep } from 'k6';
import exec from 'k6/execution';
import { traffic, optionsFor } from './config.js';
import { summary } from './summary.js';
import { searchRecipes, getRecipe, getDishTypes, listPosts, login, createComment } from './scenarios.js';

const operations = {
  search: searchRecipes,
  recipe: getRecipe,
  dish_types: getDishTypes,
  posts: listPosts,
  login,
  comment: createComment,
};

export function profile(stages) {
  const options = optionsFor(stages);
  const windows = stages.filter(stage => stage.vus || stage.rps);
  function run(data) {
    const stage = stages.find(item => item.name === exec.scenario.name);
    const index = exec.scenario.iterationInTest;
    // На самой границе окна k6 может запланировать дополнительную итерацию.
    if (stage.rps && index >= stage.rps * stage.seconds) return;
    const key = traffic[index % traffic.length];
    operations[key](data);
    if (stage.vus) sleep(1);
  }
  return { options, run, handleSummary: data => summary(data, windows) };
}
