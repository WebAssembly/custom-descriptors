// META: global=window,dedicatedworker,jsshell
// META: script=/wasm/jsapi/wasm-module-builder.js

function addConfigureAll(builder) {
  builder.$prototypesTypeIndex = builder.addArray(kWasmExternRef, true, kNoSuperType, true);
  builder.$methodsTypeIndex = builder.addArray(kWasmFuncRef, true, kNoSuperType, true);
  builder.$dataTypeIndex = builder.addArray(kWasmI8, true, kNoSuperType, true);
  builder.$configureAllTypeIndex = builder.addType({
    params: [wasmRefNullType(builder.$prototypesTypeIndex),
             wasmRefNullType(builder.$methodsTypeIndex),
             wasmRefNullType(builder.$dataTypeIndex),
             kWasmExternRef],
    results: []
  });
  builder.$configureAllFuncIndex = builder.addImport("wasm:js/prototypes",
                                                  "configureAll",
                                                  builder.$configureAllTypeIndex);
}

function asWasmFunction(f, sig) {
  const builder = new WasmModuleBuilder();
  const importIndex = builder.addImport("f", "f", sig);
  builder.addExport("f", importIndex);
  return builder.instantiate({ f: { f } }).exports.f;
}

function encodeU32(val) {
  const bytes = [];
  do {
    let byte = val & 0x7f;
    val >>>= 7;
    if (val !== 0) byte |= 0x80;
    bytes.push(byte);
  } while (val !== 0);
  return bytes;
}

let stringToBytes;

let makeProtosArray;
let makeMethodsArray;
let makeDataArray;
let configureAll;

let makeStructWithProto;
let getStructCount;
let setStructCount;

setup(() => {
  // Export configureAll and the utility functions we will use in these tests.
  const builder = new WasmModuleBuilder();
  addConfigureAll(builder);

  const refPrototypes = wasmRefNullType(builder.$prototypesTypeIndex);
  const refMethods = wasmRefNullType(builder.$methodsTypeIndex);
  const refData = wasmRefNullType(builder.$dataTypeIndex);

  builder.startRecGroup();
  const descTypeIndex = builder.nextTypeIndex() + 1;
  const structTypeIndex = builder.addStruct({
    descriptor: descTypeIndex,
    fields: [makeField(kWasmI32, true)],
  });
  builder.addStruct({
    describes: structTypeIndex,
    fields: [makeField(kWasmExternRef, false)],
  });
  builder.endRecGroup();

  const refStruct = wasmRefNullType(structTypeIndex);

  builder
    .addFunction("makeProtosArray", makeSig([kWasmI32], [refPrototypes]))
    .addBody([
      kExprLocalGet, 0,
      ...GCInstr(kExprArrayNewDefault), builder.$prototypesTypeIndex,
    ])
    .exportFunc();

  builder
    .addFunction("setProto", makeSig([refPrototypes, kWasmI32, kWasmExternRef], []))
    .addBody([
      kExprLocalGet, 0,
      kExprLocalGet, 1,
      kExprLocalGet, 2,
      ...GCInstr(kExprArraySet), builder.$prototypesTypeIndex,
    ])
    .exportFunc();

  builder
    .addFunction("makeMethodsArray", makeSig([kWasmI32], [refMethods]))
    .addBody([
      kExprLocalGet, 0,
      ...GCInstr(kExprArrayNewDefault), builder.$methodsTypeIndex,
    ])
    .exportFunc();

  builder
    .addFunction("setMethod", makeSig([refMethods, kWasmI32, kWasmFuncRef], []))
    .addBody([
      kExprLocalGet, 0,
      kExprLocalGet, 1,
      kExprLocalGet, 2,
      ...GCInstr(kExprArraySet), builder.$methodsTypeIndex,
    ])
    .exportFunc();

  builder
    .addFunction("makeDataArray", makeSig([kWasmI32], [refData]))
    .addBody([
      kExprLocalGet, 0,
      ...GCInstr(kExprArrayNewDefault), builder.$dataTypeIndex,
    ])
    .exportFunc();

  builder
    .addFunction("setData", makeSig([refData, kWasmI32, kWasmI32], []))
    .addBody([
      kExprLocalGet, 0,
      kExprLocalGet, 1,
      kExprLocalGet, 2,
      ...GCInstr(kExprArraySet), builder.$dataTypeIndex
    ])
    .exportFunc();

  builder.addExport("configureAll", builder.$configureAllFuncIndex);

  builder
    .addFunction("makeStructWithProto", makeSig([kWasmExternRef], [refStruct]))
    .addBody([
      kExprLocalGet, 0,
      ...GCInstr(kExprStructNew), descTypeIndex,
      ...GCInstr(kExprStructNewDefaultDesc), structTypeIndex,
    ])
    .exportFunc();

  builder
    .addFunction("getStructCount", makeSig([refStruct], [kWasmI32]))
    .addBody([
      kExprLocalGet, 0,
      ...GCInstr(kExprStructGet), structTypeIndex, 0,
    ])
    .exportFunc();

  builder
    .addFunction("setStructCount", makeSig([refStruct, kWasmI32], []))
    .addBody([
      kExprLocalGet, 0,
      kExprLocalGet, 1,
      ...GCInstr(kExprStructSet), structTypeIndex, 0,
    ])
    .exportFunc();

  const instance = builder.instantiate({}, { builtins: ["js/prototypes"] });

  makeProtosArray = (protos) => {
    const array = instance.exports.makeProtosArray(protos.length);
    for (let i = 0; i < protos.length; i++) {
      instance.exports.setProto(array, i, protos[i]);
    }
    return array;
  };

  makeMethodsArray = (methods) => {
    const array = instance.exports.makeMethodsArray(methods.length);
    for (let i = 0; i < methods.length; i++) {
      instance.exports.setMethod(array, i, methods[i]);
    }
    return array;
  };

  makeDataArray = (data) => {
    const array = instance.exports.makeDataArray(data.length);
    for (let i = 0; i < data.length; i++) {
      instance.exports.setData(array, i, data[i]);
    }
    return array;
  };

  configureAll = instance.exports.configureAll;
  makeStructWithProto = instance.exports.makeStructWithProto;
  getStructCount = instance.exports.getStructCount;
  setStructCount = instance.exports.setStructCount;
  stringToBytes = builder.stringToBytes;
});

test(() => {
  // Check that the builtin validates and the module instantiates.
  const builder = new WasmModuleBuilder();
  addConfigureAll(builder);
  const buffer = builder.toBuffer();

  assert_true(WebAssembly.validate(buffer, { builtins: ["js/prototypes"] }));

  // This should not throw, even though the import is not explicitly provided.
  const module = new WebAssembly.Module(buffer, { builtins: ["js/prototypes"] });
  new WebAssembly.Instance(module, { builtins: ["js/prototypes"]});
}, "import builtin");

test(() => {
  // Putting the types in a non-trivial rec group means the import will have an
  // unexpected type.
  const builder = new WasmModuleBuilder();
  builder.startRecGroup();
  addConfigureAll(builder);
  builder.endRecGroup();

  const buffer = builder.toBuffer();

  assert_false(WebAssembly.validate(buffer, { builtins: ["js/prototypes"] }));

  // It should still validate when not using the builtins.
  assert_true(WebAssembly.validate(buffer));

  assert_throws_js(WebAssembly.CompileError, () => {
    new WebAssembly.Module(buffer, { builtins: ["js/prototypes"] });
  });
}, "wrong import type");

test(() => {
  // A trivial call to configureAll that does not configure anything succeeds.
  configureAll(makeProtosArray([]),
               makeMethodsArray([]),
               makeDataArray([0]),
               null);
}, "trivial");

test(() => {
  // Null array operands cause traps.
  assert_throws_js(WebAssembly.RuntimeError, () => {
    configureAll(null, makeMethodsArray([]), makeDataArray([0]), null);
  });
  assert_throws_js(WebAssembly.RuntimeError, () => {
    configureAll(makeProtosArray([]), null, makeDataArray([0]), null);
  });
  assert_throws_js(WebAssembly.RuntimeError, () => {
    configureAll(makeProtosArray([]), makeMethodsArray([]), null, null);
  });
}, "null array references");

test(() => {
  // An empty data array will cause a trap.
  assert_throws_js(WebAssembly.RuntimeError, () => {
    configureAll(makeProtosArray([]),
                 makeMethodsArray([]),
                 makeDataArray([]),
                 null);
  });
}, "empty data");

test(() => {
  // Extra prototypes will cause a trap.
  assert_throws_js(WebAssembly.RuntimeError, () => {
    configureAll(makeProtosArray([{}]),
                 makeMethodsArray([]),
                 makeDataArray([0]),
                 null);
  });
}, "extra prototypes");

test(() => {
  // Extra methods will cause a trap.
  assert_throws_js(WebAssembly.RuntimeError, () => {
    configureAll(makeProtosArray([]),
                 makeMethodsArray([getStructCount]),
                 makeDataArray([0]),
                 null);
  });
}, "extra methods");

test(() => {
  // Extra data will cause a trap.
  assert_throws_js(WebAssembly.RuntimeError, () => {
    configureAll(makeProtosArray([]),
                 makeMethodsArray([]),
                 makeDataArray([0, 0]),
                 null);
  });
}, "extra data");

test(() => {
  // Configure a method, getter, and setter on an imported prototype object
  // attached to an exported struct.
  const data = [
    1, // one prototype
    ...wasmSignedLeb(-1), // no parent prototype
    0, // no constructor
    3, // three method configs
    0x00, // method "count"
    ...stringToBytes("count"),
    0x01, // getter "x"
    ...stringToBytes("x"),
    0x02, // setter "x"
    ...stringToBytes("x"),
  ];

  const proto = {};
  configureAll(makeProtosArray([proto]),
               makeMethodsArray([getStructCount, getStructCount, setStructCount]),
               makeDataArray(data),
               null);

  const struct = makeStructWithProto(proto);
  assert_equals(Object.getPrototypeOf(struct), proto);

  assert_true(Object.hasOwn(proto, "count"));
  assert_true(Object.hasOwn(proto, "x"));

  const countProp = Object.getOwnPropertyDescriptor(proto, "count");
  assert_true(countProp.writable);
  assert_false(countProp.enumerable);
  assert_true(countProp.configurable);
  assert_true(Object.hasOwn(countProp, "value"));
  assert_false(Object.hasOwn(countProp, "get"));
  assert_false(Object.hasOwn(countProp, "set"));
  assert_not_equals(countProp.value, getStructCount);

  const xProp = Object.getOwnPropertyDescriptor(proto, "x");
  assert_false(xProp.enumerable);
  assert_true(xProp.configurable);
  assert_false(Object.hasOwn(xProp, "writable"));
  assert_false(Object.hasOwn(xProp, "value"));
  assert_true(Object.hasOwn(xProp, "get"));
  assert_true(Object.hasOwn(xProp, "set"));
  assert_not_equals(xProp.get, getStructCount);
  assert_not_equals(xProp.set, setStructCount);

  assert_equals(struct.count(), 0);
  assert_equals(struct.x, 0);
  assert_equals(struct.x = 42, 42);
  assert_equals(struct.x, 42);
  assert_equals(struct.count(), 42);
}, "configure methods");

test(() => {
  // Null methods cause traps.
  for (let methodKind of [0x00, 0x01, 0x02]) {
    const data = [
      1, // one prototype
      ...wasmSignedLeb(-1), // no parent prototype
      0, // no constructor
      1, // one method configs
      methodKind, // method, getter, or setter "count"
      ...stringToBytes("count"),
    ];

    const proto = {};
    assert_throws_js(WebAssembly.RuntimeError, () => {
      configureAll(makeProtosArray([proto]),
                  makeMethodsArray([null]),
                  makeDataArray(data),
                  null);
    });
  }
}, "null methods");

test(() => {
  // Configuring methods where properties cannot be written fails.
  const data = [
    1, // one prototype
    ...wasmSignedLeb(-1), // no parent prototype
    0, // no constructor
    1, // one method config
    0x00, // method "x"
    ...stringToBytes("x"),
  ];

  let dataArray = makeDataArray(data);
  let methodsArray = makeMethodsArray([getStructCount]);

  const nonextensible = {};
  Object.preventExtensions(nonextensible);

  const unwritable = {};
  Object.defineProperty(unwritable, "x", { writable: false });

  for (let disallowed of [null, undefined, nonextensible, unwritable, 10, "foo"]) {
    const protosArray = makeProtosArray([disallowed]);
    assert_throws_js(TypeError, () => {
      configureAll(protosArray, methodsArray, dataArray, null);
    });
  }

  const rewritable = { x: 5 };
  Object.preventExtensions(rewritable);

  const otherUnwritable = {};
  Object.defineProperty(otherUnwritable, "y", { writable: false });

  for (let allowed of [rewritable, otherUnwritable]) {
    const protosArray = makeProtosArray([allowed]);
    configureAll(protosArray, methodsArray, dataArray, null);
    assert_true(Object.hasOwn(allowed, "x"));
    assert_equals(makeStructWithProto(allowed).x(), 0);
  }
}, "rewrite properties");

test(() => {
  // Configure a static method, getter, and setter on a newly created constructor.
  const data = [
    1, // one prototype
    ...wasmSignedLeb(-1), // no parent prototype
    1, // one constructor
    ...stringToBytes("MyStruct"),
    3, // three static method configs
    0x00, // method "method"
    ...stringToBytes("method"),
    0x01, // getter "x"
    ...stringToBytes("x"),
    0x02, // setter "x"
    ...stringToBytes("x"),
    0, // no non-static methods
  ];

  const proto = {};
  const constructors = {};
  var count = 0;
  const method = asWasmFunction((x) => { return count + x; }, kSig_i_i);
  const getter = asWasmFunction(() => { return count; }, kSig_i_v);
  const setter = asWasmFunction((x) => { count = x; }, kSig_v_i);
  configureAll(makeProtosArray([proto]),
               makeMethodsArray([
                 makeStructWithProto,
                 method,
                 getter,
                 setter,
               ]),
               makeDataArray(data),
               constructors);

  assert_true(Object.hasOwn(proto, "constructor"));
  assert_true(Object.hasOwn(constructors, "MyStruct"));

  const constructorProp = Object.getOwnPropertyDescriptor(proto, "constructor");
  assert_true(constructorProp.configurable);
  assert_false(constructorProp.enumerable);
  assert_true(constructorProp.writable);
  assert_true(Object.hasOwn(constructorProp, "value"));
  assert_false(Object.hasOwn(constructorProp, "get"));
  assert_false(Object.hasOwn(constructorProp, "set"));

  const myStructProp = Object.getOwnPropertyDescriptor(constructors, "MyStruct");
  assert_true(myStructProp.configurable);
  assert_true(myStructProp.enumerable);
  assert_true(myStructProp.writable);
  assert_true(Object.hasOwn(myStructProp, "value"));
  assert_false(Object.hasOwn(myStructProp, "get"));
  assert_false(Object.hasOwn(myStructProp, "set"));

  const MyStruct = constructors.MyStruct;
  assert_equals(proto.constructor, MyStruct);
  assert_not_equals(MyStruct, makeStructWithProto);
  assert_equals(Object.getPrototypeOf(MyStruct), Function.prototype);

  assert_true(Object.hasOwn(MyStruct, "prototype"));
  assert_true(Object.hasOwn(MyStruct, "method"));
  assert_true(Object.hasOwn(MyStruct, "name"));
  assert_true(Object.hasOwn(MyStruct, "x"));

  const prototypeProp = Object.getOwnPropertyDescriptor(MyStruct, "prototype");
  assert_false(prototypeProp.configurable);
  assert_false(prototypeProp.enumerable);
  assert_false(prototypeProp.writable);
  assert_true(Object.hasOwn(prototypeProp, "value"));
  assert_false(Object.hasOwn(prototypeProp, "get"));
  assert_false(Object.hasOwn(prototypeProp, "set"));
  assert_equals(MyStruct.prototype, proto);

  const methodProp = Object.getOwnPropertyDescriptor(MyStruct, "method");
  assert_true(methodProp.configurable);
  assert_false(methodProp.enumerable);
  assert_true(methodProp.writable);
  assert_true(Object.hasOwn(methodProp, "value"));
  assert_false(Object.hasOwn(methodProp, "get"));
  assert_false(Object.hasOwn(methodProp, "set"));
  assert_equals(MyStruct.method, method);

  const nameProp = Object.getOwnPropertyDescriptor(MyStruct, "name");
  assert_true(nameProp.configurable);
  assert_false(nameProp.enumerable);
  assert_false(nameProp.writable);
  assert_true(Object.hasOwn(nameProp, "value"));
  assert_false(Object.hasOwn(nameProp, "get"));
  assert_false(Object.hasOwn(nameProp, "set"));
  assert_equals(MyStruct.name, "MyStruct");

  const xProp = Object.getOwnPropertyDescriptor(MyStruct, "x");
  assert_true(xProp.configurable);
  assert_false(xProp.enumerable);
  assert_false(Object.hasOwn(xProp, "writable"));
  assert_false(Object.hasOwn(xProp, "value"));
  assert_true(Object.hasOwn(xProp, "get"));
  assert_true(Object.hasOwn(xProp, "set"));
  assert_equals(xProp.get, getter);
  assert_equals(xProp.set, setter);

  assert_true(makeStructWithProto(proto) instanceof MyStruct);
  assert_true(MyStruct(proto) instanceof MyStruct);
  assert_true(new MyStruct(proto) instanceof MyStruct);

  assert_equals(MyStruct.method(42), 42);
  assert_equals(MyStruct.x, 0);
  assert_equals(count, 0);
  assert_equals(MyStruct.x = 42, 42);
  assert_equals(MyStruct.x, 42);
  assert_equals(count, 42);
  assert_equals(MyStruct.method(42), 84);
}, "configure static methods");

test(() => {
  // Configuring a constructor fails if there are no methods.
  const data = [
    1, // one prototype
    ...wasmSignedLeb(-1), // no parent prototype
    1, // one constructor
    ...stringToBytes("Foo"),
    0, // no static methods
    0, // no non-static methods
  ];

  assert_throws_js(WebAssembly.RuntimeError, () => {
    configureAll(makeProtosArray([{}]),
                 makeMethodsArray([]),
                 makeDataArray(data),
                 {});
  });
}, "no available constructor");

test(() => {
  // If we configure a constructor, it is a TypeError to try to write it to a
  // null or otherwise nonextensible constructors object
  const data = [
    1, // one prototype
    ...wasmSignedLeb(-1), // no parent prototype
    1, // one constructor
    ...stringToBytes("Foo"),
    0, // no static methods,
    0, // no non-static methods
  ];

  const nonextensible = {};
  Object.preventExtensions(nonextensible);

  const unwritable = {};
  Object.defineProperty(unwritable, "Foo", { writable: false });

  for (disallowed of [null, undefined, 10, "foo", nonextensible, unwritable]) {
    assert_throws_js(TypeError, () => {
      configureAll(makeProtosArray([{}]),
                   makeMethodsArray([makeStructWithProto]),
                   makeDataArray(data),
                   disallowed);
    });
  }
}, "unwritable constructors object");

test(() => {
  // Null static methods cause traps.
  for (let methodKind of [0x00, 0x01, 0x02]) {
    const data = [
      1, // one prototype
      ...wasmSignedLeb(-1), // no parent prototype
      1, // one constructor
      ...stringToBytes("Foo"),
      1, // one static method configs
      methodKind, // method, getter, or setter "method"
      ...stringToBytes("method"),
      0, // no non-static methods
    ];

    const proto = {};
    const constructors = {};
    assert_throws_js(WebAssembly.RuntimeError, () => {
      configureAll(makeProtosArray([proto]),
                  makeMethodsArray([makeStructWithProto, null, null, null]),
                  makeDataArray(data),
                  constructors);
    });
  }
}, "null static methods");

test(() => {
  // We should be able to set the parent prototype.
  const data = [
    2, // two prototypes
    ...wasmSignedLeb(-1), // no parent prototype
    0, // no constructor
    0, // no methods
    0, // parent prototype index 0
    0, // no constructor
    0, // no methods
  ];

  for (let allowed of [null, {}, Object.getPrototypeOf({}), new Proxy({}, {})]) {
    let proto = {};
    configureAll(makeProtosArray([allowed, proto]),
                 makeMethodsArray([]),
                 makeDataArray(data),
                 null);
    assert_equals(Object.getPrototypeOf(proto), allowed);
  }

  for (let disallowed of [undefined, 10, "foo"]) {
    let proto = {};
    assert_throws_js(TypeError, () => {
      configureAll(makeProtosArray([disallowed, proto]),
                   makeMethodsArray([]),
                   makeDataArray(data),
                   null);
    });
  }
}, "configure parent prototypes");

test(() => {
  // We should be able to configure entire prototype chains.
  const data = [
    4, // four prototypes
    ...wasmSignedLeb(-1), // no parent prototype
    0, 0, // no constructor or methods
    0, // parent prototype index 0
    0, 0, // no constructor or methods
    1, // parent prototype index 1
    0, 0, // no constructor or methods
    2, // parent prototype index 2
    0, 0, // no constructor or methods
  ];

  const a = {};
  const b = {};
  const c = {};
  const d = {};

  configureAll(makeProtosArray([d, c, b, a]),
               makeMethodsArray([]),
               makeDataArray(data),
               null);

  assert_equals(Object.getPrototypeOf(a), b);
  assert_equals(Object.getPrototypeOf(b), c);
  assert_equals(Object.getPrototypeOf(c), d);
  assert_equals(Object.getPrototypeOf(d), Object.getPrototypeOf({}));
}, "prototype chain");

test(() => {
  // Configure parent prototypes alongside constructors and methods.
  const data = [
    2, // two prototypes
    ...wasmSignedLeb(-1), // no parent prototype
    1, ...stringToBytes("Base"), 0, // constructor "Base", no static methods
    1, 0x00, ...stringToBytes("getCount"), // method "getCount"
    0, // parent prototype index 0
    1, ...stringToBytes("Sub"), 0, // constructor "Sub", no static methods
    1, 0x00, ...stringToBytes("setCount"), // method "setCount"
  ];

  const baseProto = {};
  const subProto = {};
  const constructors = {};

  configureAll(
    makeProtosArray([baseProto, subProto]),
    makeMethodsArray([
      makeStructWithProto,
      getStructCount,
      makeStructWithProto,
      setStructCount,
    ]),
    makeDataArray(data),
    constructors,
  );

  assert_equals(Object.getPrototypeOf(subProto), baseProto);
  assert_equals(Object.getPrototypeOf(constructors.Base), Function.prototype);
  assert_equals(Object.getPrototypeOf(constructors.Sub), constructors.Base);
  const sub = new constructors.Sub(subProto);
  assert_true(sub instanceof constructors.Sub);
  assert_true(sub instanceof constructors.Base);
  assert_equals(sub.getCount(), 0);
  sub.setCount(7);
  assert_equals(sub.getCount(), 7);

  const childProto = {};
  const failData = [
    2, // two prototypes
    ...wasmSignedLeb(-1), // no parent prototype
    0, 0, // no constructor or methods
    0, // parent prototype index 0
    1, ...stringToBytes("Sub"), 0, // constructor "Sub", no static methods
    0, // no methods
  ];

  // Passing null as the constructors object causes installing constructor
  // "Sub" to throw a TypeError. Because parentidx is read and applied before
  // constructor configuration, childProto's prototype has already been set to
  // baseProto when that TypeError is thrown.
  assert_throws_js(TypeError, () => {
    configureAll(
      makeProtosArray([baseProto, childProto]),
      makeMethodsArray([makeStructWithProto]),
      makeDataArray(failData),
      null,
    );
  });
  assert_equals(Object.getPrototypeOf(childProto), baseProto);
}, "parent prototype with constructors and methods");

test(() => {
  // Constructor prototypes follow parentidx when the parent protoconfig also
  // configured a constructor.
  let staticVal = 10;
  const sMethod = asWasmFunction((x) => staticVal + x, kSig_i_i);
  const sGet = asWasmFunction(() => staticVal, kSig_i_v);
  const sSet = asWasmFunction((v) => { staticVal = v; }, kSig_v_i);
  const baseOverride = asWasmFunction(() => 1, kSig_i_v);
  const midMethod = asWasmFunction((x) => x * 2, kSig_i_i);
  const midOverride = asWasmFunction(() => 2, kSig_i_v);

  const data = [
    3, // three prototypes
    // 0: Base with static members and an instance "constructor" method that
    // overwrites baseProto.constructor.
    ...wasmSignedLeb(-1), // no parent prototype
    1, ...stringToBytes("Base"), // constructor "Base"
    4, // four static methods
    0x00, ...stringToBytes("sMethod"), // static method "sMethod"
    0x01, ...stringToBytes("sProp"), // static getter "sProp"
    0x02, ...stringToBytes("sProp"), // static setter "sProp"
    0x00, ...stringToBytes("override"), // static method "override"
    1, 0x00, ...stringToBytes("constructor"), // one instance method "constructor"
    // 1: Mid inherits from Base and overrides static "override".
    0, // parent prototype index 0
    1, ...stringToBytes("Mid"), // constructor "Mid"
    2, // two static methods
    0x00, ...stringToBytes("midMethod"), // static method "midMethod"
    0x00, ...stringToBytes("override"), // static method "override"
    0, // no instance methods
    // 2: Sub inherits from Mid.
    1, // parent prototype index 1
    1, ...stringToBytes("Sub"), 0, // constructor "Sub", no static methods
    0, // no instance methods
  ];

  const baseProto = {};
  const midProto = {};
  const subProto = {};
  const constructors = {};

  configureAll(
    makeProtosArray([baseProto, midProto, subProto]),
    makeMethodsArray([
      makeStructWithProto,
      sMethod, sGet, sSet, baseOverride,
      getStructCount,
      makeStructWithProto,
      midMethod, midOverride,
      makeStructWithProto,
    ]),
    makeDataArray(data),
    constructors,
  );

  assert_equals(Object.getPrototypeOf(constructors.Base), Function.prototype);
  assert_equals(Object.getPrototypeOf(constructors.Mid), constructors.Base);
  assert_equals(Object.getPrototypeOf(constructors.Sub), constructors.Mid);

  // Overwriting baseProto.constructor must not affect Mid's prototype.
  assert_not_equals(baseProto.constructor, constructors.Base);

  assert_equals(constructors.Base.sMethod(5), 15);
  assert_equals(constructors.Mid.sMethod(5), 15);
  assert_equals(constructors.Sub.sMethod(5), 15);
  assert_equals(constructors.Sub.midMethod(6), 12);

  assert_equals(constructors.Sub.sProp, 10);
  constructors.Sub.sProp = 25;
  assert_equals(constructors.Base.sProp, 25);
  assert_equals(constructors.Sub.sMethod(5), 30);

  assert_equals(constructors.Base.override(), 1);
  assert_equals(constructors.Mid.override(), 2);
  assert_equals(constructors.Sub.override(), 2);
}, "constructor prototype inheritance");

test(() => {
  // Constructor prototypes fall back to Function.prototype when parentidx is -1
  // or when the immediate parent protoconfig does not configure a constructor.

  // 1. Immediate parent has no constructorconfig.
  const noParentCtorData = [
    2, // two prototypes
    ...wasmSignedLeb(-1), // proto 0: no parent prototype
    0, 0, // no constructor or methods
    0, // proto 1: parent prototype index 0
    1, ...stringToBytes("Child"), 0, // constructor "Child", no static methods
    0, // no instance methods
  ];
  const parentProto = {};
  const childProto = {};
  const noParentCtorCtors = {};
  configureAll(
    makeProtosArray([parentProto, childProto]),
    makeMethodsArray([makeStructWithProto]),
    makeDataArray(noParentCtorData),
    noParentCtorCtors,
  );
  assert_equals(Object.getPrototypeOf(childProto), parentProto);
  assert_equals(Object.getPrototypeOf(noParentCtorCtors.Child), Function.prototype);

  // 2. Grandparent has a constructorconfig, but immediate parent does not.
  const skipCtorData = [
    3, // three prototypes
    ...wasmSignedLeb(-1), // proto 0: no parent prototype
    1, ...stringToBytes("GrandParent"), 0, // constructor "GrandParent", no static methods
    0, // no instance methods
    0, // proto 1: parent prototype index 0
    0, 0, // no constructor or methods
    1, // proto 2: parent prototype index 1
    1, ...stringToBytes("GrandChild"), 0, // constructor "GrandChild", no static methods
    0, // no instance methods
  ];
  const gpProto = {};
  const midProto = {};
  const gcProto = {};
  const skipCtorCtors = {};
  configureAll(
    makeProtosArray([gpProto, midProto, gcProto]),
    makeMethodsArray([makeStructWithProto, makeStructWithProto]),
    makeDataArray(skipCtorData),
    skipCtorCtors,
  );
  assert_equals(Object.getPrototypeOf(midProto), gpProto);
  assert_equals(Object.getPrototypeOf(gcProto), midProto);
  assert_equals(Object.getPrototypeOf(skipCtorCtors.GrandParent), Function.prototype);
  assert_equals(Object.getPrototypeOf(skipCtorCtors.GrandChild), Function.prototype);

  // 3. Parent already has a .constructor property, but no constructorconfig.
  class JSBase {}
  const subProto = {};
  const jsParentCtors = {};
  configureAll(
    makeProtosArray([JSBase.prototype, subProto]),
    makeMethodsArray([makeStructWithProto]),
    makeDataArray(noParentCtorData),
    jsParentCtors,
  );
  assert_equals(Object.getPrototypeOf(subProto), JSBase.prototype);
  assert_equals(Object.getPrototypeOf(jsParentCtors.Child), Function.prototype);
}, "constructor prototype defaults to Function.prototype");

test(() => {
  // Both static and instance method counts are limited to 100,000 entries per
  // constructor/prototype, trapping at the vector length before installing any
  // methods.
  const kMaxMethods = 100000;

  // 1. Instance method limit traps before installing the first method.
  for (const overLimit of [kMaxMethods + 1, 0xffffffff]) {
    const proto = {};
    assert_throws_js(WebAssembly.RuntimeError, () => {
      configureAll(
        makeProtosArray([proto]),
        makeMethodsArray([getStructCount]),
        makeDataArray([
          1, // one prototype
          ...wasmSignedLeb(-1), // no parent prototype
          0, // no constructor
          ...encodeU32(overLimit), // instance method count over limit
          0x00, ...stringToBytes("first"), // instance method "first"
        ]),
        null,
      );
    });
    assert_false(Object.hasOwn(proto, "first"));
  }

  // 2. Static method limit traps before installing the first static method.
  for (const overLimit of [kMaxMethods + 1, 0xffffffff]) {
    const ctors = {};
    assert_throws_js(WebAssembly.RuntimeError, () => {
      configureAll(
        makeProtosArray([{}]),
        makeMethodsArray([makeStructWithProto, getStructCount]),
        makeDataArray([
          1, // one prototype
          ...wasmSignedLeb(-1), // no parent prototype
          1, ...stringToBytes("Foo"), // constructor "Foo"
          ...encodeU32(overLimit), // static method count over limit
          0x00, ...stringToBytes("first"), // static method "first"
        ]),
        ctors,
      );
    });
    assert_true(Object.hasOwn(ctors, "Foo"));
    assert_false(Object.hasOwn(ctors.Foo, "first"));
  }

  // 3. Constructor and its static method remain installed if instance method
  // count then exceeds the limit.
  const proto3 = {};
  const ctors3 = {};
  assert_throws_js(WebAssembly.RuntimeError, () => {
    configureAll(
      makeProtosArray([proto3]),
      makeMethodsArray([makeStructWithProto, getStructCount, getStructCount]),
      makeDataArray([
        1, // one prototype
        ...wasmSignedLeb(-1), // no parent prototype
        1, ...stringToBytes("Foo"), // constructor "Foo"
        1, 0x00, ...stringToBytes("s"), // one static method "s"
        ...encodeU32(kMaxMethods + 1), // instance method count over limit
        0x00, ...stringToBytes("first"), // instance method "first"
      ]),
      ctors3,
    );
  });
  assert_true(Object.hasOwn(ctors3.Foo, "s"));
  assert_false(Object.hasOwn(proto3, "first"));

  // 4. Over-limit instance method count on null prototype throws RuntimeError
  // at the vector length check (before TypeError for null prototype).
  assert_throws_js(WebAssembly.RuntimeError, () => {
    configureAll(
      makeProtosArray([null]),
      makeMethodsArray([]),
      makeDataArray([
        1, // one prototype
        ...wasmSignedLeb(-1), // no parent prototype
        0, // no constructor
        ...encodeU32(kMaxMethods + 1), // instance method count over limit
      ]),
      null,
    );
  });
}, "method count limits");

test(() => {
  // A prototype cannot be its own parent.
  const data = [
    1, // one prototype
    0, // parent prototype index 0
    0, 0, // no constructor or methods
  ];

  assert_throws_js(WebAssembly.RuntimeError, () => {
    configureAll(makeProtosArray([{}]),
                 makeMethodsArray([]),
                 makeDataArray(data),
                 null);
  });
}, "prototype self reference");

test(() => {
  // Parent prototypes must not be forward references.
  const data = [
    2, // two prototypes
    1, // parent prototype index 1
    0, 0, // no constructor or methods
    ...wasmSignedLeb(-1), // no parent prototype
    0, 0, // no constructor or methods
  ];

  assert_throws_js(WebAssembly.RuntimeError, () => {
    configureAll(makeProtosArray([{}, {}]),
                 makeMethodsArray([]),
                 makeDataArray(data),
                 null);
  });
}, "prototype forward reference");

test(() => {
  // Trap if we unexpectedly run out of data.
  for (const data of [
    [
      1, // one prototype
      // missing parent prototype index
    ],
    [
      1, // one prototype
      ...wasmSignedLeb(-1), // no parent prototype
      0, // no constructor
      // missing method count
    ],
  ]) {
    assert_throws_js(WebAssembly.RuntimeError, () => {
      configureAll(makeProtosArray([{}]),
                   makeMethodsArray([]),
                   makeDataArray(data),
                   null);
    });
  }
}, "early end of data");

test(() => {
  // Trap on invalid data, e.g. invalid property kinds.
  const data = [
    1, // one prototype
    ...wasmSignedLeb(-1), // no parent prototype
    0, // no constructor
    1, // one method
    0x03, // invalid property kind
    ...stringToBytes("invalid"),
  ];

  assert_throws_js(WebAssembly.RuntimeError, () => {
    configureAll(makeProtosArray([{}]),
                 makeMethodsArray([getStructCount]),
                 makeDataArray(data),
                 null);
  });
}, "invalid property kind");

test(() => {
  // Trap if a prototype has more than one constructor.
  const data = [
    1, // one prototype
    ...wasmSignedLeb(-1), // no parent prototype
    2, // two constructors
    0, // no static methods
    0, // no static methods
    0, // no non-static methods
  ];

  assert_throws_js(WebAssembly.RuntimeError, () => {
    configureAll(makeProtosArray([{}]),
                 makeMethodsArray([makeStructWithProto, makeStructWithProto]),
                 makeDataArray(data),
                 null);
  });
}, "multiple constructors");

test(() => {
  // Names are encoded as UTF-8.
  const data = [
    1, // one prototype
    ...wasmSignedLeb(-1), // no parent prototype
    1, // one constructor
    0x4, // four bytes in name
    0xF0, 0x9F, 0x8E, 0xB6, // U+1F3B6 (🎶)
    0, // no static methods
    1, // one method
    0x00, // normal method
    0x3, // three bytes in name
    0xea, 0x99, 0xae, // U+A66E (ꙮ)
  ];

  const proto = {};
  const constructors = {};
  configureAll(makeProtosArray([proto]),
               makeMethodsArray([makeStructWithProto, getStructCount]),
               makeDataArray(data),
               constructors);
  assert_true(Object.hasOwn(constructors, "\u{1F3B6}"));
  assert_true(Object.hasOwn(proto, "\u{A66E}"));
}, "UTF-8 names");

test(() => {
  // Trap if a method name has invalid UTF-8.
  const data = [
    1, // one prototype
    ...wasmSignedLeb(-1), // no parent prototype
    0, // no constructor
    1, // one method
    0x00, // normal method
    0x2, // two bytes in name
    0b11011111, 0b00000000, // invalid UTF-8
  ];

  assert_throws_js(WebAssembly.RuntimeError, () => {
    configureAll(makeProtosArray([{}]),
                 makeMethodsArray([getStructCount]),
                 makeDataArray(data),
                 null);
  });
}, "invalid method name");

test(() => {
  // Trap if a constructor name has invalid UTF-8.
  const data = [
    1, // one prototype
    ...wasmSignedLeb(-1), // no parent prototype
    1, // one constructor
    0x3, // three bytes in name
    0b11100000, 0b10000000, 0b00000000, // invalid UTF-8
    0, // no static methods
    0, // no non-static methods
  ];

  assert_throws_js(WebAssembly.RuntimeError, () => {
    configureAll(makeProtosArray([{}]),
                 makeMethodsArray([makeStructWithProto]),
                 makeDataArray(data),
                 {});
  });
}, "invalid constructor name");

test(() => {
  // Configured methods, getters, and setters get the name and length that
  // CreateConfiguredMethod gives them. The length does not count the
  // receiver parameter.
  const data = [
    1, // one prototype
    ...wasmSignedLeb(-1), // no parent prototype
    0, // no constructor
    4, // four method configs
    0x00, // method "count"
    ...stringToBytes("count"),
    0x00, // method "seven"
    ...stringToBytes("seven"),
    0x01, // getter "x"
    ...stringToBytes("x"),
    0x02, // setter "x"
    ...stringToBytes("x"),
  ];

  const proto = {};
  const seven = asWasmFunction(() => 7, kSig_i_v);
  configureAll(makeProtosArray([proto]),
               makeMethodsArray([getStructCount, seven, getStructCount,
                                 setStructCount]),
               makeDataArray(data),
               null);

  assert_equals(proto.count.name, "count");
  assert_equals(proto.count.length, 0);
  // A function without parameters still gets length 0.
  assert_equals(proto.seven.name, "seven");
  assert_equals(proto.seven.length, 0);

  const xProp = Object.getOwnPropertyDescriptor(proto, "x");
  assert_equals(xProp.get.name, "get x");
  assert_equals(xProp.get.length, 0);
  assert_equals(xProp.set.name, "set x");
  assert_equals(xProp.set.length, 1);

  // The receiver is passed as the first parameter, and extra arguments are
  // ignored as usual.
  const struct = makeStructWithProto(proto);
  assert_equals(struct.seven(), 7);
  assert_equals(struct.seven(1, 2), 7);
}, "method names and lengths");

test(() => {
  // A configured method converts its receiver to the type of the first
  // parameter, so it throws a TypeError for a receiver of the wrong type.
  const data = [
    1, // one prototype
    ...wasmSignedLeb(-1), // no parent prototype
    0, // no constructor
    1, // one method config
    0x00, // method "count"
    ...stringToBytes("count"),
  ];

  const proto = {};
  configureAll(makeProtosArray([proto]),
               makeMethodsArray([getStructCount]),
               makeDataArray(data),
               null);

  for (const receiver of [{}, 42, "foo", proto]) {
    assert_throws_js(TypeError, () => proto.count.call(receiver));
  }
  assert_equals(proto.count.call(makeStructWithProto(proto)), 0);
}, "method receiver of the wrong type");

test(() => {
  // A configured constructor gets the length of its function. Static methods
  // are the exported functions themselves, so they keep their own length.
  const data = [
    1, // one prototype
    ...wasmSignedLeb(-1), // no parent prototype
    1, // one constructor
    ...stringToBytes("Pair"),
    1, // one static method config
    0x00, // method "make"
    ...stringToBytes("make"),
    0, // no non-static methods
  ];

  const proto = {};
  const constructors = {};
  const pair = asWasmFunction((a, b) => a + b, kSig_i_ii);
  configureAll(makeProtosArray([proto]),
               makeMethodsArray([pair, pair]),
               makeDataArray(data),
               constructors);

  const Pair = constructors.Pair;
  assert_equals(Pair.name, "Pair");
  assert_equals(Pair.length, 2);
  const lengthProp = Object.getOwnPropertyDescriptor(Pair, "length");
  assert_true(lengthProp.configurable);
  assert_false(lengthProp.enumerable);
  assert_false(lengthProp.writable);
  assert_equals(Pair.make, pair);
  assert_equals(Pair.make.length, 2);
}, "constructor name and length");

test(() => {
  // Without new, a configured constructor returns the result of its
  // function. With new, it returns that result if it is an object, and
  // otherwise a new ordinary object whose prototype comes from NewTarget.
  const data = [
    3, // three prototypes
    ...wasmSignedLeb(-1), // no parent prototype
    1, // one constructor
    ...stringToBytes("ReturnsNumber"),
    0, // no static methods
    0, // no non-static methods
    ...wasmSignedLeb(-1), // no parent prototype
    1, // one constructor
    ...stringToBytes("ReturnsNothing"),
    0, // no static methods
    0, // no non-static methods
    ...wasmSignedLeb(-1), // no parent prototype
    1, // one constructor
    ...stringToBytes("ReturnsStruct"),
    0, // no static methods
    0, // no non-static methods
  ];

  const numberProto = {};
  const nothingProto = {};
  const structProto = {};
  const constructors = {};
  const otherProto = {};
  configureAll(
      makeProtosArray([numberProto, nothingProto, structProto]),
      makeMethodsArray([
        asWasmFunction(() => 5, kSig_i_v),
        asWasmFunction(() => {}, kSig_v_v),
        asWasmFunction(() => makeStructWithProto(otherProto),
                       makeSig([], [kWasmAnyRef])),
      ]),
      makeDataArray(data),
      constructors);

  const {ReturnsNumber, ReturnsNothing, ReturnsStruct} = constructors;

  assert_equals(ReturnsNumber(), 5);
  const fromNumber = new ReturnsNumber();
  assert_equals(typeof fromNumber, "object");
  assert_equals(Object.getPrototypeOf(fromNumber), numberProto);
  assert_true(fromNumber instanceof ReturnsNumber);

  assert_equals(ReturnsNothing(), undefined);
  const fromNothing = new ReturnsNothing();
  assert_equals(Object.getPrototypeOf(fromNothing), nothingProto);

  // An object result is returned as it is, with its own prototype.
  const fromStruct = new ReturnsStruct();
  assert_equals(Object.getPrototypeOf(fromStruct), otherProto);
  assert_equals(Object.getPrototypeOf(ReturnsStruct()), otherProto);
}, "constructor results with and without new");

test(() => {
  // The ordinary object that new creates for a non-object result gets its
  // prototype from NewTarget, so configured constructors can be subclassed.
  const data = [
    1, // one prototype
    ...wasmSignedLeb(-1), // no parent prototype
    1, // one constructor
    ...stringToBytes("Base"),
    0, // no static methods
    0, // no non-static methods
  ];

  const proto = {};
  const constructors = {};
  configureAll(makeProtosArray([proto]),
               makeMethodsArray([asWasmFunction(() => 5, kSig_i_v)]),
               makeDataArray(data),
               constructors);

  const Base = constructors.Base;
  class Derived extends Base {}
  const derived = new Derived();
  assert_equals(Object.getPrototypeOf(derived), Derived.prototype);
  assert_true(derived instanceof Base);

  function Other() {}
  const other = Reflect.construct(Base, [], Other);
  assert_equals(Object.getPrototypeOf(other), Other.prototype);

  // A NewTarget whose prototype property is not an object falls back to
  // %Object.prototype% of its realm.
  function NoPrototype() {}
  NoPrototype.prototype = 1;
  const fallback = Reflect.construct(Base, [], NoPrototype);
  assert_equals(Object.getPrototypeOf(fallback), Object.prototype);
}, "subclassing a configured constructor");

test(() => {
  // Each prototype must be an object or null.
  const data = [
    1, // one prototype
    ...wasmSignedLeb(-1), // no parent prototype
    0, // no constructor
    0, // no methods
  ];

  for (const disallowed of [undefined, 10, "foo", Symbol("foo"), 10n]) {
    assert_throws_js(TypeError, () => {
      configureAll(makeProtosArray([disallowed]),
                   makeMethodsArray([]),
                   makeDataArray(data),
                   null);
    });
  }

  // A null prototype with nothing to configure is allowed.
  configureAll(makeProtosArray([null]),
               makeMethodsArray([]),
               makeDataArray(data),
               null);
}, "invalid prototypes");

test(() => {
  // A null prototype cannot get a parent, a constructor, or methods.
  const cases = [
    {
      protos: [{}, null],
      methods: [],
      data: [
        2, // two prototypes
        ...wasmSignedLeb(-1), // no parent prototype
        0, 0, // no constructor or methods
        0, // parent prototype index 0
        0, 0, // no constructor or methods
      ],
    },
    {
      protos: [null],
      methods: [makeStructWithProto],
      data: [
        1, // one prototype
        ...wasmSignedLeb(-1), // no parent prototype
        1, // one constructor
        ...stringToBytes("Foo"),
        0, // no static methods
        0, // no non-static methods
      ],
    },
    {
      protos: [null],
      methods: [getStructCount],
      data: [
        1, // one prototype
        ...wasmSignedLeb(-1), // no parent prototype
        0, // no constructor
        1, // one method config
        0x00, // method "count"
        ...stringToBytes("count"),
      ],
    },
  ];

  for (const {protos, methods, data} of cases) {
    assert_throws_js(TypeError, () => {
      configureAll(makeProtosArray(protos),
                   makeMethodsArray(methods),
                   makeDataArray(data),
                   {});
    });
  }
}, "null prototype with configuration");

test(() => {
  // A parent prototype index below -1 traps.
  const data = [
    2, // two prototypes
    ...wasmSignedLeb(-1), // no parent prototype
    0, 0, // no constructor or methods
    ...wasmSignedLeb(-2), // invalid parent prototype index
    0, 0, // no constructor or methods
  ];

  assert_throws_js(WebAssembly.RuntimeError, () => {
    configureAll(makeProtosArray([{}, {}]),
                 makeMethodsArray([]),
                 makeDataArray(data),
                 null);
  });
}, "negative parent prototype index");

test(() => {
  // Trap if the data describes more prototypes than the array holds.
  const data = [
    2, // two prototypes
    ...wasmSignedLeb(-1), // no parent prototype
    0, 0, // no constructor or methods
    ...wasmSignedLeb(-1), // no parent prototype
    0, 0, // no constructor or methods
  ];

  const proto = {};
  assert_throws_js(WebAssembly.RuntimeError, () => {
    configureAll(makeProtosArray([proto]),
                 makeMethodsArray([]),
                 makeDataArray(data),
                 null);
  });
}, "missing prototypes");

test(() => {
  // Setting the parent prototype throws a TypeError when [[SetPrototypeOf]]
  // returns false, and propagates an exception that it throws.
  const data = [
    2, // two prototypes
    ...wasmSignedLeb(-1), // no parent prototype
    0, 0, // no constructor or methods
    0, // parent prototype index 0
    0, 0, // no constructor or methods
  ];

  const nonextensible = Object.preventExtensions({});
  const refusing = new Proxy({}, { setPrototypeOf() { return false; } });
  const self = {};
  for (const [parent, proto] of [[{}, nonextensible], [{}, refusing],
                                 [self, self]]) {
    assert_throws_js(TypeError, () => {
      configureAll(makeProtosArray([parent, proto]),
                   makeMethodsArray([]),
                   makeDataArray(data),
                   null);
    });
  }

  // Setting the prototype that a non-extensible object already has is fine.
  const parent = {};
  const child = Object.preventExtensions(Object.create(parent));
  configureAll(makeProtosArray([parent, child]),
               makeMethodsArray([]),
               makeDataArray(data),
               null);

  const error = new Error("setPrototypeOf");
  const throwing = new Proxy({}, { setPrototypeOf() { throw error; } });
  assert_throws_exactly(error, () => {
    configureAll(makeProtosArray([{}, throwing]),
                 makeMethodsArray([]),
                 makeDataArray(data),
                 null);
  });
}, "failing to set the parent prototype");

test(() => {
  // The constructor function and name are read before the constructors
  // object is checked, so a missing function traps even when the
  // constructors object is not an object.
  const data = [
    1, // one prototype
    ...wasmSignedLeb(-1), // no parent prototype
    1, // one constructor
    ...stringToBytes("Foo"),
    0, // no static methods
    0, // no non-static methods
  ];

  assert_throws_js(WebAssembly.RuntimeError, () => {
    configureAll(makeProtosArray([{}]),
                 makeMethodsArray([]),
                 makeDataArray(data),
                 null);
  });
}, "constructor function read before the constructors object check");
