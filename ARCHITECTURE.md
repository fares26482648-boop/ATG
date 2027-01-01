# توثيق محرك «مراسي الساحل» للعالم المفتوح ثلاثي الأبعاد

هذا المستند يشرح معمارية المحرك الأساسية وطريقة عمل كل نظام مستقل وكيفية التوسع فيه لاحقاً.

## هيكلية المشروع

```text
src/
  engine/
    core/         EngineManager, EngineClock, WebWorkerManager, EngineTypes
    rendering/    RenderPipeline, MaterialLibrary, ProceduralTextures, PBRMaterialFactory
    physics/      PhysicsWorld (Rapier3D), VehiclePhysics, CollisionLayers
    lighting/     LightingSystem, SkyWeatherSystem, TimeOfDayCycle
    audio/        AudioEngine (Web Audio API الإجرائي)
    camera/       CameraSystem (5 أنماط كاميرا)
    assets/       AssetManager, GLBLoaderService, LODManager
    world/        WorldManager, WorldMath, TerrainEngine, RoadSystem, CityDistrictBuilder, WaterSystem, FoliageSystem
    streaming/    WorldStreamingSystem, ChunkManager, ChunkTypes
    performance/  PerformanceMonitor, ObjectPool, FrustumCuller
  game/
    player/       PlayerController
    vehicles/     VehicleModelBuilder, VehicleController, VehicleCatalog
    environment/  CoastalEnvironment, StreetPropsBuilder
    traffic/      TrafficSystem
    missions/     MissionSystem
  systems/
    input/        InputManager
    save/         SaveManager
    settings/     SettingsManager
    events/       EventBus
  ui/
    menus/        StartOverlay, HUD, MobileControls, EngineDocsModal
    loading/      LoadingScreen
    settings/     SettingsDrawer
  config/         EngineConfig, WorldConfig
  utils/          MathUtils, Noise, DisposalUtils
  workers/        terrainWorker
public/assets/models/
  coastal_pavilion.glb   مجسم GLB 2.0 حقيقي لجناح المراسي الساحلي
  harbor_lighthouse.glb  مجسم GLB 2.0 حقيقي لمنارة الميناء
```

## وظيفة كل نظام وطريقة استخدامه

1. **إدارة المحرك المركزية (`EngineManager`)**  
   ينسق تهيئة جميع الأنظمة بالتسلسل مع إرسال نسب التقدم لشاشة التحميل، ويدير حلقة العرض (`requestAnimationFrame` مع جدولة `fenceSync` تلقائية للبطاقات البرمجية) والخطوة الزمنية الثابتة (`1/60s`).

2. **محرك العرض والخامات (`RenderPipeline`, `MaterialLibrary`, `ProceduralTextures`)**  
   يستخدم WebGL2 مع اكتشاف دعم WebGPU، وخريطة انعكاس `RoomEnvironment` عبر `PMREMGenerator`، وموازنة `ACESFilmicToneMapping`. الخامات الإجرائية للإسفلت والأرصفة والتضاريس وواجهات المباني والمياه مزودة بـ Mipmaps وAnisotropic Filtering وخرائط `Normal` و`Roughness` و`Emissive`.

3. **الفيزياء والتصادمات (`PhysicsWorld`, `VehiclePhysics`)**  
   مبنية على `@dimforge/rapier3d-compat` (WASM). جميع التضاريس تستخدم `Trimesh` مطابق للرسم، والمباني والجسور والنفق تستخدم `Cuboid` colliders. فيزياء السيارة معزولة تماماً وتعتمد على تعليق رباعي العجلات عبر `Raycast` وعلبة تروس من 6 سرعات وتماسك جانبي قابل للانجراف مع Interpolation للعرض السلس.

4. **التضاريس وWeb Worker وبث العالم (`WorldMath`, `terrainWorker`, `WorldStreamingSystem`)**  
   دالة `getTerrainHeight(x, z)` حتمية ومشتركة بين الخيط الرئيسي وWeb Worker لمنع أي فجوات بين القطع المجاورة (`160m × 160m`). يتم تحميل المناطق القريبة تدريجياً وتفريغ المناطق البعيدة مع التخلص الكامل من `BufferGeometry` و`Collider` لمنع تسرب الذاكرة.

5. **نظام الطرق والمدينة (`RoadSystem`, `CityDistrictBuilder`, `FoliageSystem`)**  
   يبني الطريق الساحلي متعدد الحارات، الشوارع العرضية، الأرصفة، الجسر الساحلي المعلق فوق القناة البحرية، النفق الخرساني، الأبراج التجارية والواجهات المعمارية متعددة الأجزاء، والمستودعات والحاويات الصناعية (عبر `InstancedMesh`)، وأشجار النخيل والصخور والمظلات الشاطئية.

6. **أصول GLB الحقيقية (`AssetManager`, `GLBLoaderService`)**  
   يتم تحميل ملفي `/assets/models/coastal_pavilion.glb` و`/assets/models/harbor_lighthouse.glb` عبر `GLTFLoader` مع ذاكرة تخزين مؤقتة وعدّاد مراجع وإعادة محاولة ومعالجة أخطاء صريحة دون إخفائها بمكعبات وهمية.

7. **الإضاءة ودورة الوقت والطقس (`LightingSystem`, `SkyWeatherSystem`, `TimeOfDayCycle`)**  
   دورة 24 ساعة مستمرة مع 4 أوضاع سريعة (صباح/ظهيرة/غروب/ليل)، قبة سماء GLSL بسحب متحركة ونجوم ليلاً، ظلال ديناميكية تتبع السيارة، وإضاءة تلقائية لنوافذ المباني وأعمدة الإنارة ومصابيح السيارات عند الغسق والليل.

8. **الكاميرات والصوت (`CameraSystem`, `AudioEngine`)**  
   5 أوضاع كاميرا (خلفية، أمامية، داخل المقصورة مع مقود متحرك، حرة، سينمائية) مع منع اختراق المباني والأرض عبر Raycast، ونظام صوتي إجرائي كامل عبر Web Audio API بدون ملفات خارجية.

## إعادة توليد ملفات GLB عند التعديل

```bash
node scripts/generate-glb-assets.mjs
```
