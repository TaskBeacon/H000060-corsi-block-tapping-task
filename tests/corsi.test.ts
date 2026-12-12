import {buildPlans,directionOrder,expectedResponse} from "../src/utils";
import {CorsiSpanController} from "../src/controller";
it("mirrors native sequences, order and stopping",()=>{
  expect(directionOrder(999)).toEqual(["forward","backward"]);
  const plan=buildPlans({direction:"forward",seed:60060,start_length:2,max_length:9,attempts_per_length:2,practice_trials:3,practice_length:3});
  expect(plan).toHaveLength(19);
  expect(expectedResponse(plan[0].sequence,"backward")).toEqual(["block_5","block_7","block_8"]);
  const c=new CorsiSpanController("forward",2,9,2,1);
  for(const hit of [true,false,false,false]) c.record(hit);
  expect(c.snapshot()).toMatchObject({span:2,finished:true});
});
