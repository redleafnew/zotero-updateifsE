import { ProgressWindowHelper } from "zotero-plugin-toolkit";
import { config } from "../../package.json";
import { getString } from "../utils/locale";
import { getPref } from "../utils/prefs";
import { njauCore, njauJournal } from "./njau";
import { getAbbEx } from "./abb";

// 使用 getPref得到设置：只需要key即可。
// 形如var secretKey = getPref('secretkey')

function example(
  target: any,
  propertyKey: string | symbol,
  descriptor: PropertyDescriptor,
) {
  const original = descriptor.value;
  descriptor.value = function (...args: any) {
    try {
      ztoolkit.log(`Calling example ${target.name}.${String(propertyKey)}`);
      return original.apply(this, args);
    } catch (e) {
      ztoolkit.log(`Error in example ${target.name}.${String(propertyKey)}`, e);
      throw e;
    }
  };
  return descriptor;
}

function getContextCollections(context: any): Zotero.Collection[] {
  const collection = context.collectionTreeRow?.getChildren?.();
  return collection && typeof collection.getChildItems === "function"
    ? [collection as Zotero.Collection]
    : [];
}

function getMenuContextItems(context: any): Zotero.Item[] {
  const tabType = typeof context.tabType === "string" ? context.tabType : "";
  const isReaderTab = tabType === "reader" || tabType.startsWith("reader/");
  const isNoteTab = tabType === "note";
  let items: Zotero.Item[] = Array.isArray(context.items)
    ? context.items.filter(Boolean)
    : [];

  if (!items.length && context.tabID) {
    if (isReaderTab) {
      const reader = Zotero.Reader.getByTabID(context.tabID);
      const item = reader?.itemID ? Zotero.Items.get(reader.itemID) : undefined;
      if (item) items = [item];
    } else if (isNoteTab) {
      const noteEditor = Zotero.Notes.getByTabID(context.tabID);
      const item = noteEditor?.itemID
        ? Zotero.Items.get(noteEditor.itemID)
        : undefined;
      if (item) items = [item];
    }
  }

  if (isReaderTab || isNoteTab) {
    return items.map((item) => {
      const parentID = item.parentItemID;
      return parentID ? Zotero.Items.get(parentID) || item : item;
    });
  }

  return items;
}

function getMenuEventWindow(ev: any): Window | undefined {
  return ev?.target?.ownerDocument?.defaultView;
}

function openDialogInWindow(
  dialog: any,
  title: string,
  features: any,
  parentWindow?: Window,
) {
  if (parentWindow) {
    const getGlobal = dialog.getGlobal.bind(dialog);
    dialog.getGlobal = (name: string) =>
      name === "openDialog"
        ? parentWindow.openDialog.bind(parentWindow)
        : getGlobal(name);
  }
  return dialog.open(title, features);
}

export class BasicExampleFactory {
  @example
  static registerNotifier() {
    const callback = {
      notify: async (
        event: string,
        type: string,
        ids: Array<string | number>,
        extraData: { [key: string]: any },
      ) => {
        if (!addon?.data.alive) {
          this.unregisterNotifier(notifierID);
          return;
        }
        addon.hooks.onNotify(event, type, ids, extraData);
        // 增加条目时
        // Zotero.Items.get(ids).filter(item => item.isRegularItem())
      },
    };

    // Register the callback in Zotero as an item observer

    const notifierID = Zotero.Notifier.registerObserver(callback, [
      "tab",
      "item",
      "file",
    ]);

    // Unregister callback when the window closes (important to avoid a memory leak)
    window.addEventListener(
      "unload",
      (e: Event) => {
        this.unregisterNotifier(notifierID);
      },
      false,
    );
  }

  @example
  static async exampleNotifierCallback(regularItems: any) {
    // 增加条目时 新增条目时
    //  Zotero.Items.get(ids).filter(item => item.isRegularItem())
    // var items = Zotero.Items.get(ids);
    // 增加条目时 更新
    const addUpdate = getPref(`add.update`);
    // 增加条目时 更新 条目题目改为句首字母大写
    const addItemTitleSentenceCase = getPref("update.title.sentence.case");
    // 增加条目时 更新 期刊题目改为词首字母大写
    const addPubTitleCase = getPref("update.publication.title.case");
    // 增加条目时 更新元数据
    const addUpMeta = getPref("add.upmeta");

    if (addUpdate) {
      await KeyExampleFactory.setExtra(regularItems);
    }

    if (addUpMeta) {
      await KeyExampleFactory.upMeta(regularItems);
    }

    if (addItemTitleSentenceCase) {
      HelperExampleFactory.chanItemTitleCaseDo(regularItems);
      // await KeyExampleFactory.setExtra(regularItems);
    }

    if (addPubTitleCase) {
      HelperExampleFactory.chPubTitleCase(regularItems);
    }

    // 得到添加的条目总数
    // var items = Zotero.Items.get(ids);
    // Zotero.debug(`ccc添加条目了${ids}！`)
    // HelperExampleFactory.progressWindow(ids, "success");

    // HelperExampleFactory.progressWindow('ccc添加条目了${title}！', "success");
    // try {
    //   var items = Zotero.Items.get(ids);
    //   var item = items[0];
    //   var title = item.getField('title');
    //   HelperExampleFactory.progressWindow(`ccc添加条目了${title}！`, "success");
    // } catch (error) {
    //   Zotero.debug(error)
    // }
  }

  @example
  private static unregisterNotifier(notifierID: string) {
    Zotero.Notifier.unregisterObserver(notifierID);
  }

  @example
  static registerPrefs() {
    const prefOptions = {
      pluginID: config.addonID,
      src: rootURI + "chrome/content/preferences.xhtml",
      label: getString("prefs-title"),
      image: `chrome://${config.addonRef}/content/icons/favicon.png`,
      defaultXUL: true,
    };
    Zotero.PreferencePanes.register(prefOptions);
  }
}

export class KeyExampleFactory {
  // 得到所选条目
  @example
  static getSelectedItems(items: Zotero.Item[]) {
    return items;
  }
  // 分类右击更新信息
  @example
  static async setExtraCol(collections: Zotero.Collection[]) {
    const items = collections.flatMap((c: Zotero.Collection) => c.getChildItems());
    await KeyExampleFactory.setExtra(items);
  }
  // 条目右键更新信息 右键菜单执行函数
  @example
  static async setExtraItems(items: Zotero.Item[]) {
    // var secretKey: any = Zotero.Prefs.get(`extensions.zotero.${config.addonRef}.secretkey`, true);
    const secretKey = getPref("secretkey");
    if (secretKey) {
      await KeyExampleFactory.setExtra(items);
    } else {
      const alertInfo = getString("inputSecretkey");
      HelperExampleFactory.progressWindow(alertInfo, "fail");
    }
  }
  @example
  static async setExtra(items: any) {
    let n = 0;
    for (const item of items) {
      if (UIExampleFactory.checkItem(item)) {
        //如果是期刊或会议论文才继续
        const easyscholarData = await KeyExampleFactory.getIFs(item); //得到easyscholar数据
        const chineseIFs = await KeyExampleFactory.getChineseIFs(item); //综合影响因子、复合影响因子

        //Zotero.debug('swuplLevel是' + swuplLevel);

        // 更新前清空Extra
        const emptyExtra = getPref(`update.empty.extra`);

        // 加: any为了后面不报错
        const jcr: any = getPref(`jcr.qu`);
        const basic: any = getPref(`basic`);
        const updated: any = getPref(`updated`);
        const ifs: any = getPref(`sci.if`);
        const if5: any = getPref(`sci.if5`);
        const eii: any = getPref(`ei`);
        const sciUpTop: any = getPref(`sci.up.top`);
        const sciUpSmall: any = getPref(`sci.up.small`);
        const chjcscd: any = getPref(`chjcscd`);
        const pkucore: any = getPref(`pku.core`);
        const njucore: any = getPref(`nju.core`);
        const scicore: any = getPref(`sci.core`);
        const ssci: any = getPref(`ssci`);
        const ajg: any = getPref(`ajg`);
        const utd24: any = getPref(`utd24`);
        const ft50: any = getPref(`ft50`);
        const ccf: any = getPref(`ccf`);
        const fms: any = getPref(`fms`);
        const jci: any = getPref(`jci`);
        const ahci: any = getPref(`ahci`);
        const sciwarn: any = getPref(`sciwarn`);
        const esi: any = getPref(`esi`);
        const xr: any = getPref(`xr`);
        const xrTop: any = getPref(`xrTop`);
        const xrSmall: any = getPref(`xrSmall`);
        const xrWarn: any = getPref(`xrWarn`);
        const compoundIFs: any = getPref(`com.if`);
        const comprehensiveIFs: any = getPref(`agg.if`);
        //  大学期刊分类
        const swufe = getPref(`swufe`);
        const cufe = getPref(`cufe`);
        const uibe = getPref(`uibe`);
        const sdufe = getPref(`sdufe`);
        const xdu = getPref(`xdu`);
        const swjtu = getPref(`swjtu`);
        const ruc = getPref(`ruc`);
        const xmu = getPref(`xmu`);
        const sjtu = getPref(`sjtu`);
        const fdu = getPref(`fdu`);
        const hhu = getPref(`hhu`);
        const scu = getPref(`scu`);
        const cqu = getPref(`cqu`);
        const nju = getPref(`nju`);
        const xju = getPref(`xju`);
        const cug = getPref(`cug`);
        const cju = getPref(`cju`);
        const zju = getPref(`zju`);
        const cpu = getPref(`cpu`);
        const njauCoreShow = getPref(`njau.core`);
        const njauJourShow = getPref(`njau.high.quality`);
        // 自定义数据集 custom dataset
        const clsci = getPref(`clsci`);
        const ccf_c = getPref(`ccf_c`); // better CCF
        const ami = getPref(`ami`);
        const nssf = getPref(`nssf`);
        const swupl = getPref(`swupl`); //西南政法大学

        const ABDC = getPref(`ABDC`);
        const Scopus = getPref(`Scopus`);

        const HX = getPref(`HX`);
        const CoreRankings = getPref(`CoreRankings`);
        const ESCI = getPref(`ESCI`);
        const predatoryReports = getPref(`predatoryReports`);

        // 自定义数据集
        const clsciJourID = '1642199434173014016'; // CLSCI UUID
        const amiJourID = '1648920625629810688'; //AMI UUID
        const nssfJourID = '1648936694851489792';//NSSF  UUID
        const swuplJourID = '1652662162603773952';//SWUPL  UUID 西南政法大学
        const ScopusJourID = '1635615726460694528';//Scopus  UUID
        const ABDCJourID = '1613183594358972416';//ABDC  UUID
        const CCFJourID = '1614919989423271936';//CCF  UUID
        const HXJourID = '1630107627939360768';//HX  UUID
        const CoreRankingsJourID = '1671898121325117440';//CORE-Rankings  UUID
        const ESCIJourID = '1704511887208226816';//ESCI  UUID
        const predatoryReportsJourID = '1667045962800594944';//Predatory Reports  UUID


        //  加: any为了后面不报错
        const clsciLevel: any = clsci
          ? await KeyExampleFactory.getCustomIFs(item, clsciJourID)
          : undefined;
        // get better CCF result from custom dataset
        const ccfLevel: any = ccf_c
          ? await KeyExampleFactory.getCustomIFs(item, CCFJourID)
          : undefined; // better CCF
        const amiLevel: any = ami
          ? await KeyExampleFactory.getCustomIFs(item, amiJourID)
          : undefined;
        const nssfLevel: any = nssf
          ? await KeyExampleFactory.getCustomIFs(item, nssfJourID)
          : undefined;
        const swuplLevel: any = swupl
          ? await KeyExampleFactory.getCustomIFs(item, swuplJourID)
          : undefined;
        const ScopusLevel: any = Scopus
          ? await KeyExampleFactory.getCustomIFs(item, ScopusJourID)
          : undefined;
        const ABDCLevel: any = ABDC
          ? await KeyExampleFactory.getCustomIFs(item, ABDCJourID)
          : undefined;
        const HXLevel: any = HX
          ? await KeyExampleFactory.getCustomIFs(item, HXJourID)
          : undefined;
        //CORE Rankings
        const CoreRankingsLevel: any = CoreRankings
          ? await KeyExampleFactory.getCustomIFs(item, CoreRankingsJourID)
          : undefined;
        const ESCILevel: any = ESCI
          ? await KeyExampleFactory.getCustomIFs(item, ESCIJourID)
          : undefined;
        const predatoryReportsLevel: any = predatoryReports
          ? await KeyExampleFactory.getCustomIFs(item, predatoryReportsJourID)
          : undefined;
        const njauHighQuality = njauJourShow
          ? await njauJournal(item)
          : undefined;
        // 如果得到easyScholar、影响因子、法学数据或南农数据才算更新成功
        // 增加Scopus和ABDC更新检测
        if (
          easyscholarData ||
          chineseIFs ||
          clsciLevel ||
          amiLevel ||
          nssfLevel ||
          (Scopus && ScopusLevel) ||
          (ABDC && ABDCLevel) ||
          (HX && HXLevel) ||
          (CoreRankings && CoreRankingsLevel) ||
          (ESCI && ESCILevel) ||
          (predatoryReports && predatoryReportsLevel) ||
          njauCore(item) ||
          njauHighQuality
        ) {
          if (emptyExtra) {
            item.setField("extra", "");
          }
          n++;

        }

        try {
          if (easyscholarData) {
            //如果得到easyscholar数据再写入
            // n++ //如果得到easyScholar数据才算更新成功
            // HelperExampleFactory.progressWindow(easyscholarData['sci'], 'success')
            if (jcr && (easyscholarData["sci"] || easyscholarData["ssci"] )) {
              ztoolkit.ExtraField.setExtraField(
                item,
                "JCR分区",
                easyscholarData["sci"] != undefined ? //SCI JCR分区如果不存在用SSCI的JCR分区
                easyscholarData["sci"] : easyscholarData["ssci"],
              );
            }
            if (updated && easyscholarData["sciUp"]) {
              ztoolkit.ExtraField.setExtraField(
                item,
                "中科院分区升级版",
                easyscholarData["sciUp"],
              );
            }
            if (basic && easyscholarData["sciBase"]) {
              ztoolkit.ExtraField.setExtraField(
                item,
                "中科院分区基础版",
                easyscholarData["sciBase"],
              );
            }
            if (ifs && easyscholarData["sciif"]) {
              ztoolkit.ExtraField.setExtraField(
                item,
                "影响因子",
                easyscholarData["sciif"],
              );
            }
            if (if5 && easyscholarData["sciif5"]) {
              ztoolkit.ExtraField.setExtraField(
                item,
                "5年影响因子",
                easyscholarData["sciif5"],
              );
            }
            if (eii && easyscholarData["eii"]) {
              ztoolkit.ExtraField.setExtraField(item, "EI", "是");
            }
            //if (sciUpTop && easyscholarData["sciUpTop"]) {
            if (sciUpTop) {
              ztoolkit.ExtraField.setExtraField(
                item,
                "中科院升级版Top分区",
                easyscholarData["sciUpTop"],
              );
            }
            if (sciUpSmall && easyscholarData["sciUpSmall"]) {
              ztoolkit.ExtraField.setExtraField(
                item,
                "中科院升级版小类分区",
                easyscholarData["sciUpSmall"],
              );
            }
            if (chjcscd && easyscholarData["cscd"]) {
              ztoolkit.ExtraField.setExtraField(
                item,
                "CSCD",
                easyscholarData["cscd"],
              );
            }
            if (pkucore && easyscholarData["pku"]) {
              ztoolkit.ExtraField.setExtraField(
                item,
                "中文核心期刊/北大核心",
                "是",
              );
            }
            if (njucore && easyscholarData["cssci"]) {
              ztoolkit.ExtraField.setExtraField(
                item,
                "CSSCI/南大核心",
                easyscholarData["cssci"],
              );
            }
            if (scicore && easyscholarData["zhongguokejihexin"]) {
              ztoolkit.ExtraField.setExtraField(item, "中国科技核心期刊", "是");
            }
            if (ssci && easyscholarData["ssci"]) {
              ztoolkit.ExtraField.setExtraField(
                item,
                "SSCI",
                easyscholarData["ssci"],
              );
            }
            if (ajg && easyscholarData["ajg"]) {
              ztoolkit.ExtraField.setExtraField(
                item,
                "AJG",
                easyscholarData["ajg"],
              );
            }
            if (utd24 && easyscholarData["utd24"]) {
              ztoolkit.ExtraField.setExtraField(
                item,
                "UTD24",
                easyscholarData["utd24"],
              );
            }
            if (ft50 && easyscholarData["ft50"]) {
              ztoolkit.ExtraField.setExtraField(
                item,
                "FT50",
                easyscholarData["ft50"],
              );
            }
            if (ccf && easyscholarData["ccf"]) {
              ztoolkit.ExtraField.setExtraField(
                item,
                "CCF",
                easyscholarData["ccf"],
              );
            }
            if (fms && easyscholarData["fms"]) {
              ztoolkit.ExtraField.setExtraField(
                item,
                "FMS",
                easyscholarData["fms"],
              );
            }
            if (jci && easyscholarData["jci"]) {
              ztoolkit.ExtraField.setExtraField(
                item,
                "JCI",
                easyscholarData["jci"],
              );
            }
            if (ahci && easyscholarData["ahci"]) {
              ztoolkit.ExtraField.setExtraField(
                item,
                "AHCI",
                easyscholarData["ahci"],
              );
            }
            // SCI预警 sci warn
            //if (sciwarn && easyscholarData["sciwarn"]) {
            if (sciwarn) {
              ztoolkit.ExtraField.setExtraField(
                item,
                "中科院预警",
                easyscholarData["sciwarn"],
              );
            }
            // esi
            if (esi && easyscholarData["esi"]) {
              ztoolkit.ExtraField.setExtraField(
                item,
                "ESI",
                easyscholarData["esi"],
              );
            }
            // 新锐分区
            if (xr && easyscholarData["xr"]) {
              ztoolkit.ExtraField.setExtraField(
                item,
                "新锐分区",
                easyscholarData["xr"],
              );
            }
            if (xrTop && easyscholarData["xrTop"]) {
              ztoolkit.ExtraField.setExtraField(
                item,
                "新锐Top分区",
                easyscholarData["xrTop"],
              );
            }
            if (xrSmall && easyscholarData["xrSmall"]) {
              ztoolkit.ExtraField.setExtraField(
                item,
                "新锐小类分区",
                easyscholarData["xrSmall"],
              );
            }
            if (xrWarn && easyscholarData["xrWarn"]) {
              ztoolkit.ExtraField.setExtraField(
                item,
                "新锐预警",
                easyscholarData["xrWarn"],
              );
            }
            // 西南财经大学
            if (swufe && easyscholarData["swufe"]) {
              ztoolkit.ExtraField.setExtraField(
                item,
                "西南财经大学",
                easyscholarData["swufe"],
              );
            }
            // 中央财经大学
            if (cufe && easyscholarData["cufe"]) {
              ztoolkit.ExtraField.setExtraField(
                item,
                "中央财经大学",
                easyscholarData["cufe"],
              );
            }
            // 对外经济贸易大学
            if (uibe && easyscholarData["uibe"]) {
              ztoolkit.ExtraField.setExtraField(
                item,
                "对外经济贸易大学",
                easyscholarData["uibe"],
              );
            }
            // 山东财经大学
            if (sdufe && easyscholarData["sdufe"]) {
              ztoolkit.ExtraField.setExtraField(
                item,
                "山东财经大学",
                easyscholarData["sdufe"],
              );
            }
            // 西安电子科技大学
            if (xdu && easyscholarData["xdu"]) {
              ztoolkit.ExtraField.setExtraField(
                item,
                "西安电子科技大学",
                easyscholarData["xdu"],
              );
            }
            // 西南交通大学
            if (swjtu && easyscholarData["swjtu"]) {
              ztoolkit.ExtraField.setExtraField(
                item,
                "西南交通大学",
                easyscholarData["swjtu"],
              );
            }
            // 中国人民大学
            if (ruc && easyscholarData["ruc"]) {
              ztoolkit.ExtraField.setExtraField(
                item,
                "中国人民大学",
                easyscholarData["ruc"],
              );
            }
            // 厦门大学
            if (xmu && easyscholarData["xmu"]) {
              ztoolkit.ExtraField.setExtraField(
                item,
                "厦门大学",
                easyscholarData["xmu"],
              );
            }
            // 上海交通大学
            if (sjtu && easyscholarData["sjtu"]) {
              ztoolkit.ExtraField.setExtraField(
                item,
                "上海交通大学",
                easyscholarData["sjtu"],
              );
            }
            // 复旦大学
            if (fdu && easyscholarData["fdu"]) {
              ztoolkit.ExtraField.setExtraField(
                item,
                "复旦大学",
                easyscholarData["fdu"],
              );
            }
            // 河海大学
            if (hhu && easyscholarData["hhu"]) {
              ztoolkit.ExtraField.setExtraField(
                item,
                "河海大学",
                easyscholarData["hhu"],
              );
            }
            // 四川大学
            if (scu && easyscholarData["scu"]) {
              ztoolkit.ExtraField.setExtraField(
                item,
                "四川大学",
                easyscholarData["scu"],
              );
            }
            // 重庆大学
            if (cqu && easyscholarData["cqu"]) {
              ztoolkit.ExtraField.setExtraField(
                item,
                "重庆大学",
                easyscholarData["cqu"],
              );
            }
            // 南京大学
            if (nju && easyscholarData["nju"]) {
              ztoolkit.ExtraField.setExtraField(
                item,
                "南京大学",
                easyscholarData["nju"],
              );
            }
            // 新疆大学
            if (xju && easyscholarData["xju"]) {
              ztoolkit.ExtraField.setExtraField(
                item,
                "新疆大学",
                easyscholarData["xju"],
              );
            }
            // 中国地质大学
            if (cug && easyscholarData["cug"]) {
              ztoolkit.ExtraField.setExtraField(
                item,
                "中国地质大学",
                easyscholarData["cug"],
              );
            }
            // 长江大学
            if (cju && easyscholarData["cju"]) {
              ztoolkit.ExtraField.setExtraField(
                item,
                "长江大学",
                easyscholarData["cju"],
              );
            }
            // 浙江大学
            if (zju && easyscholarData["zju"]) {
              ztoolkit.ExtraField.setExtraField(
                item,
                "浙江大学",
                easyscholarData["zju"],
              );
            }
            // 中国药科大学
            if (cpu && easyscholarData["cpu"]) {
              ztoolkit.ExtraField.setExtraField(
                item,
                "中国药科大学",
                easyscholarData["cpu"],
              );
            }
          }
        } catch (error) {
          Zotero.debug("影响因子设置失败！");
        }

        //复合影响因子、综合影响因子
        if (chineseIFs) {
          // 如果得到复合影响因子、综合影响因子再写入
          // if (!chineseIFs) { return } // 否则后面会报错
          if (compoundIFs) {
            ztoolkit.ExtraField.setExtraField(
              item,
              "复合影响因子",
              chineseIFs[0],
            );
          }
          if (comprehensiveIFs) {
            ztoolkit.ExtraField.setExtraField(
              item,
              "综合影响因子",
              chineseIFs[1],
            );
          }
        }

        // 大学期刊分类
        // 南农核心期刊分类、高水平高质量期刊
        if (njauCoreShow && njauCore(item) != undefined) {
          ztoolkit.ExtraField.setExtraField(item, "南农核心", njauCore(item));
        }
        if (njauJourShow && njauHighQuality != undefined) {
          ztoolkit.ExtraField.setExtraField(
            item,
            "南农高质量",
            njauHighQuality,
          );
        }

        // 自定义数据集
        // CLSCI
        if (clsci && clsciLevel != undefined) {
          ztoolkit.ExtraField.setExtraField(item, "CLSCI", "是");
        }
        if (ccf_c && ccfLevel != undefined) {
          // if field is already set, don't set it again
          // if not set, try to set it from custom dataset
          if (ztoolkit.ExtraField.getExtraField(item, "CCF") == undefined) {
            ztoolkit.ExtraField.setExtraField(item, "CCF", ccfLevel);
          }
        }
        // AMI
        if (ami && amiLevel != undefined) {
          ztoolkit.ExtraField.setExtraField(item, "AMI", amiLevel);
        }
        // NSSF
        if (nssf && nssfLevel != undefined) {
          ztoolkit.ExtraField.setExtraField(item, "NSSF", nssfLevel);
        }
        // ABDC
        if (ABDC && ABDCLevel != undefined) {
          ztoolkit.ExtraField.setExtraField(item, "ABDC", ABDCLevel);
        }
        // Scopus
        if (Scopus && ScopusLevel != undefined) {
          ztoolkit.ExtraField.setExtraField(item, "Scopus", "是");
        }
        // HX
        if (HX && HXLevel != undefined) {
          ztoolkit.ExtraField.setExtraField(item, 'HX', HXLevel);
        }
        // CoreRankings
        if (CoreRankings && CoreRankingsLevel != undefined) {
          ztoolkit.ExtraField.setExtraField(item, 'CORE评级', CoreRankingsLevel);
        }
        // ESCI
        if (ESCI && ESCILevel != undefined) {
          ztoolkit.ExtraField.setExtraField(item, 'ESCI', "是");
        }
        // Predatory Reports
        if (predatoryReports && predatoryReportsLevel != undefined) {
          ztoolkit.ExtraField.setExtraField(item, '掠夺性期刊预警', "是");
        }

        Zotero.debug("swupl是" + swupl + "swuplLevel是" + swuplLevel);
        // 西南政法大学 SWUPL
        if (swupl && swuplLevel != undefined) {
          ztoolkit.ExtraField.setExtraField(item, "SWUPL", swuplLevel);
        }

        // 期刊缩写更新
        try {
          HelperExampleFactory.upJourAbb(item);
        } catch (error) {
          Zotero.debug("期刊缩写更新失败！");
        }
        item.saveTx();

        // 暂停1.x秒再抓取，随机等待时间1.xs

        await Zotero.Promise.delay(1000 + Math.round(Math.random() * 1000));
      }
    }

    // var whiteSpace = HelperExampleFactory.whiteSpace();
    if (n > 0) {
      HelperExampleFactory.progressWindow(
        getString("upIfsSuccess", { args: { count: n } }),
        "success",
      );
      // Zotero.debug('okkkk' + getString('upIfsSuccess', { args: { count: n } }));
    } else {
      HelperExampleFactory.progressWindow(`${getString("upIfsFail")}`, "fail");
    }
  }

  @example
  // 从easyScholar获取数据 获得影响因子新接口函数
  static async getIFs(item: Zotero.Item) {
    const secretKey: any = getPref(`secretkey`);
    //得到查询字段，期刊用期刊题目，会议论文用会议名称
    let publicationTitle =
      Zotero.ItemTypes.getName(item.itemTypeID) == "journalArticle"
        ? encodeURIComponent(item.getField("publicationTitle") as any)
        : encodeURIComponent(item.getField("conferenceName") as any);

    // 处理PANS, 期刊中包含Proceedings of the National Academy of Sciences即为Proceedings of the National Academy of Sciences
    const pattPNAS = new RegExp(
      encodeURIComponent("Proceedings of the National Academy of Sciences"),
      "i",
    );
    const resultPNAS = pattPNAS.test(publicationTitle);
    publicationTitle = resultPNAS
      ? encodeURIComponent(
          "Proceedings of the National Academy of Sciences of the United States of America",
        )
      : publicationTitle;

    const url = `https://easyscholar.cc/open/getPublicationRank?secretKey=${secretKey}&publicationName=${publicationTitle}`;
    try {
      const resp = await Zotero.HTTP.request("GET", url);
      const updateJson = JSON.parse(resp.responseText);
      if (updateJson["data"]["officialRank"]["all"]) {
        return updateJson["data"]["officialRank"]["all"];
      } else {
        // HelperExampleFactory.progressWindow(`${getString('upIfsFail')}`, 'fail');
        Zotero.debug("easyScholar中无此期刊");
        Zotero.debug(updateJson["msg"]);
      }
    } catch (e) {
      // HelperExampleFactory.progressWindow(`${getString('upIfsFail')}`, 'fail');
      Zotero.debug("获取easyScholar信息失败");
      Zotero.debug(String(e));
    }
  }

  @example
  // 得到自定义期刊级别
  static async getCustomIFs(item: Zotero.Item, jourID: any) {
    const secretKey = Zotero.Prefs.get(
      "extensions.zotero.greenfrog.secretkey",
      true,
    );
    // var secretKey = getPref('secretkey');
    //publicationTitle =encodeURIComponent(item.getField('publicationTitle'));
    // var publicationTitle = Zotero.ItemTypes.getName(item.itemTypeID) == 'journalArticle' ?
    //   encodeURIComponent(item.getField('publicationTitle')) :
    //   encodeURIComponent(item.getField('conferenceName'));

    Zotero.debug("publicationTitle: " + item.getField("publicationTitle"));
    Zotero.debug("conferenceName: " + item.getField("conferenceName"));
    Zotero.debug("proceedingsTitle: " + item.getField("proceedingsTitle"));

    // if journalArticle, get publicationTitle; if conferencePaper, get conferenceName and if conferencePaper and no conferenceName, get proceedingsTitle
    let publicationTitle =
      Zotero.ItemTypes.getName(item.itemTypeID) == "journalArticle"
        ? encodeURIComponent(item.getField("publicationTitle") as any)
        : item.getField("conferenceName")
          ? encodeURIComponent(item.getField("conferenceName") as any)
          : item.getField("proceedingsTitle")
            ? encodeURIComponent(item.getField("proceedingsTitle") as any)
            : "";

    Zotero.debug("publication: " + publicationTitle);

    // 处理PANS, 期刊中包含Proceedings of the National Academy of Sciences即为Proceedings of the National Academy of Sciences
    const pattPNAS = new RegExp(
      encodeURIComponent("Proceedings of the National Academy of Sciences"),
      "i",
    );
    const resultPNAS = pattPNAS.test(publicationTitle);
    publicationTitle = resultPNAS
      ? encodeURIComponent(
          "Proceedings of the National Academy of Sciences of the United States of America",
        )
      : publicationTitle;

    const url = `https://easyscholar.cc/open/getPublicationRank?secretKey=${secretKey}&publicationName=${publicationTitle}`;
    try {
      const req = await Zotero.HTTP.request("GET", url, {
        responseType: "json",
      });
      const rankInfo = req.response?.data?.customRank?.rankInfo?.find(
        (e: any) => e.uuid == jourID,
      );
      if (!rankInfo) {
        return undefined;
      }
      // 得到 rank
      let rankValue: string | undefined;
      try {
        const rank = req.response?.data?.customRank?.rank;
        if (rank != "") {
          rankValue = rank
            .find((item: any) => item.slice(0, -4) == jourID)
            ?.slice(-1);
        }
      } catch (e) {
        Zotero.debug("获取自定义数据集rank失败");
      }

      // rankValue转为数字加1得到期刊级别
      if (rankValue != undefined) {
        const levelField =
          parseInt(rankValue) == 1
            ? "oneRankText"
            : parseInt(rankValue) == 2
              ? "twoRankText"
              : undefined;
        if (!levelField) {
          return undefined;
        }
        const level = rankInfo[levelField];
        // Zotero.debug('level是' + level);

        return level;
      } else {
        return undefined;
      }
    } catch (error) {
      Zotero.debug("获取自定义数据集期刊级别失败！" + error);
    }
  }

  @example
  // 获取复合影响因子及综合影响因子代码源于@l0o0，感谢 20250722
  // 设置复合影响因子及综合影响因子20220709
  // 后续可用"https://kns.cnki.net/knavi/journals/searchbaseinfo", 20240929
  // 类似功能 https://github.com/MuiseDestiny/zotero-style/discussions/288
  // 代码源于@l0o0，@polygon不是茉莉花插件中的，感谢。
  static async getChineseIFs(item: Zotero.Item) {
    const chineseIFs = [];
    let pubT = item.getField("publicationTitle");
    const pattern = new RegExp("[\u4E00-\u9FA5]+");
    if (pattern.test(String(pubT))) {
      // 如果期刊名中含有中文才进行替换
      try {
        // const formData = new window.FormData();
        // formData.append("searchStateJson", `{"StateID":"","Platfrom":"","QueryTime":"","Account":"knavi","ClientToken":"","Language":"","CNode":{"PCode":"SQN63324","SMode":"","OperateT":""},"QNode":{"SelectT":"","Select_Fields":"","S_DBCodes":"","QGroup":[{"Key":"subject","Logic":1,"Items":[],"ChildItems":[{"Key":"txt","Logic":1,"Items":[{"Key":"txt_1","Title":"","Logic":1,"Name":"TI","Operate":"%","Value":"'${pubT}'","ExtendType":0,"ExtendValue":"","Value2":""}],"ChildItems":[]}]}],"OrderBy":"OTA|DESC","GroupBy":"","Additon":""}}`);
        // formData.append("displaymode", "1");
        // formData.append("pageindex", "1");
        // formData.append("pagecount", "21");
        // formData.append("searchType", "刊名(曾用刊名)");
        // formData.append("switchdata", "search");

        // const res = await Zotero.HTTP.request("POST",
        //   "https://kns.cnki.net/knavi/journals/searchbaseinfo",
        //   {
        //     headers: {
        //       "Content-Type": "multipart/form-data"
        //     },
        //     body: formData as any
        //   }
        // ) //注释时间 20270722
        // const journalName = "食品科学";
       const resp = await Zotero.HTTP.request(
            "GET",
            // 原地址121.196.229.180:8080修改为soil.magiczotero.top 20261213
            `http://soil.magiczotero.top/v1/journals/cnki/${encodeURI(pubT)}`,
            {headers: {pluginID: "greenfrog@redleafnew.me"}}
        );
        // return JSON.parse(resp.responseText);

        // const compoundIF = res.responseText.match(/复合影响因子：([\d\.]+)/)?.[1]
        // const comprehensiveIF = res.responseText.match(/综合影响因子：([\d\.]+)/)?.[1] //20250722
        const compoundIF = JSON.parse(resp.responseText).data.fhyz
        const comprehensiveIF = JSON.parse(resp.responseText).data.zhyz

        if (compoundIF !== undefined) {
          chineseIFs.push(compoundIF);
          Zotero.debug("复合影响因子是： " + compoundIF );
        }
        if (comprehensiveIF !== undefined) {
          chineseIFs.push(comprehensiveIF);
        }
        return chineseIFs;
      } catch (e) {
        Zotero.debug("复合影响因子、综合影响因子获取失败！");
        return;
      }
    }
  }

  //分类右击更新信息
  @example
  static async upMetaCol(collections: Zotero.Collection[]) {
    const items = collections.flatMap((c: Zotero.Collection) => c.getChildItems());
    await KeyExampleFactory.upMeta(items);
  }
  //条目右键更新信息
  @example
  static async upMetaItems(items: Zotero.Item[]) {
    await KeyExampleFactory.upMeta(items);
  }

  @example
  //更新元数据执行函数
  // 代码来源于Quick动作
  //https://getquicker.net/Sharedaction?code=78da8f40-e73a-46e8-da6b-08da76a0d1ac和
  // https://getquicker.net/Sharedaction?code=305c5f6e-4f15-445c-996a-08dace1ee4e7
  //感谢@ttChen老师的源代码
  static async upMeta(items: any) {
    // var items = KeyExampleFactory.getSelectedItems();
    // var item = items[0];
    let n = 0;
    const pattern = new RegExp("[\u4E00-\u9FA5]+");
    for (const item of items) {
      if (UIExampleFactory.checkItem(item)) {
        //如果期刊或会议论文才继续
        const title: any = item.getField("title");
        const doi = item.getField("DOI");
        const lan = pattern.test(title) ? "zh-CN" : "en-US";
        if (lan == "zh-CN") {
          //中文条目
          async function getCNKIDetailURLByTitle(title: any) {
            const queryJson = {
              Platform: "",
              DBCode: "CFLS",
              KuaKuCode:
                "CJFQ,CCND,CIPD,CDMD,BDZK,CISD,SNAD,CCJD,GXDB_SECTION,CJFN,CCVD",
              QNode: {
                QGroup: [
                  {
                    Key: "Subject",
                    Title: "",
                    Logic: 1,
                    Items: [
                      {
                        Title: "篇名",
                        Name: "TI",
                        Value: title,
                        Operate: "%=",
                        BlurType: "",
                      },
                    ],
                    ChildItems: [],
                  },
                ],
              },
            };

            const PostDATA =
              "IsSearch=true&QueryJson=" +
              encodeURIComponent(JSON.stringify(queryJson)) +
              `&PageName=defaultresult&DBCode=CFLS&KuaKuCodes=CJFQ%2CCCND%2CCIPD%2CCDMD%2CBDZK%2CCISD%2CSNAD%2CCCJD%2CGXDB_SECTION%2CCJFN%2CCCVD` +
              `&CurPage=1&RecordsCntPerPage=20&CurDisplayMode=listmode&CurrSortField=RELEVANT&CurrSortFieldType=desc&IsSentenceSearch=false&Subject=`;

            function getCookieSandbox() {
              const cookieData = `Ecp_ClientId=3210724131801671689;
            cnkiUserKey=2bf7144a-ddf6-3d32-afb8-d4bf82473d9f;
            RsPerPage=20;
            Ecp_ClientIp=58.154.105.222;
            Ecp_Userid=5002973;
            Hm_lvt_38f33a73da35494cc56a660420d5b6be=1657977228,1658755426,1659774372,1659793220;
            UM_distinctid=183d49fcff858b-0941bfea87e982-76492e2f-384000-183d49fcff9119c;
            knsLeftGroupSelectItem=1%3B2%3B; dsorder=relevant;
            _pk_ref=%5B%22%22%2C%22%22%2C1669645320%2C%22https%3A%2F%2Feasyscholar.cc%2F%22%5D;
            _pk_id=c26caf7b-3374-4899-9370-488df5c09825.1661393760.22.1669645320.1669645320.;
            Ecp_loginuserbk=db0172; Ecp_IpLoginFail=22113066.94.113.19;
            ASP.NET_SessionId=5mzsjs1nrl1tf0b5ec450grz; SID_kns8=123152;
            CurrSortField=%e7%9b%b8%e5%85%b3%e5%ba%a6%2frelevant%2c(%e5%8f%91%e8%a1%a8%e6%97%b6%e9%97%b4%2c%27time%27);
            CurrSortFieldType=DESC; dblang=ch`;

              const userAgent =
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/107.0.0.0 Safari/537.36 Edg/107.0.1418.56";
              const url = "https://cnki.net/";
              // @ts-ignore - Plugin instance is not typed
              return new Zotero.CookieSandbox("", url, cookieData, userAgent);
            }

            const requestHeaders = {
              Accept: "text/html, */*; q=0.01",
              "Accept-Encoding": "gzip, deflate, br",
              "Accept-Language":
                "zh-CN,zh;q=0.9,en;q=0.8,en-GB;q=0.7,en-US;q=0.6",
              Connection: "keep-alive",
              "Content-Length": "992",
              "Content-Type":
                "application/x-www-form-urlencoded; charset=UTF-8",
              Host: "kns.cnki.net",
              Origin: "https://kns.cnki.net",
              Referer: `https://kns.cnki.net/kns8/defaultresult/index?kw=${encodeURIComponent(title)}&korder=TI`,
              "Sec-Fetch-Dest": "empty",
              "Sec-Fetch-Mode": "cors",
              "Sec-ch-ua": `"Microsoft Edge"; v = "107", "Chromium"; v = "107", "Not=A?Brand"; v = "24"`,
              "Sec-Fetch-Site": "same-origin",
              "X-Requested-With": "XMLHttpRequest",
            };

            const postUrl = "https://kns.cnki.net/kns8/Brief/GetGridTableHtml";

            function getHtml(responseText: any) {
              // @ts-ignore - Plugin instance is not typed
              const parser = Components.classes[
                "@mozilla.org/xmlextras/domparser;1"
                // @ts-ignore - Plugin instance is not typed
              ].createInstance(Components.interfaces.nsIDOMParser);
              const html = parser.parseFromString(responseText, "text/html");
              return html;
            }
            const resp = await Zotero.HTTP.request("POST", postUrl, {
              headers: requestHeaders,
              cookieSandbox: getCookieSandbox(),
              body: PostDATA,
            });
            return getHtml(resp.responseText);
          }
          function updateField(field: any, newItem: any, oldItem: Zotero.Item) {
            const newFieldValue = newItem[field],
              oldFieldValue = oldItem.getField(field);
            if (newFieldValue && newFieldValue !== oldFieldValue) {
              oldItem.setField(field, newFieldValue);
            }
          }
          function updateINFO(newItem: any, oldItemID: number) {
            const oldItem = Zotero.Items.get(oldItemID);
            if (!oldItem) return;
            oldItem.setCreators(newItem["creators"]);
            // 可根据下述网址增减需要更新的Field.
            // https://www.zotero.org/support/dev/client_coding/javascript_api/search_fields
            const fields = [
              "title",
              "publicationTitle",
              "journalAbbreviation",
              "volume",
              "issue",
              "date",
              "pages",
              "ISSN",
              "url",
              "abstractNote",
              "DOI",
              "type",
              "publisher",
            ];
            for (const field of fields) {
              updateField(field, newItem, oldItem);
            }
            oldItem.saveTx();
            Zotero.debug("succeeded!");
          }
          //中文条目更新函数
          const selectedItem = item;
          const ItemID = selectedItem.id;
          const title: any = selectedItem.getField("title");
          const publicationTitle = selectedItem.getField("publicationTitle");
          let html: any;
          let url: any;
          try {
            html = await getCNKIDetailURLByTitle(title);
            if (publicationTitle != "") {
              url = (Zotero.Utilities as any).xpath(
                html,
                `//td[normalize-space(string(.))="${publicationTitle}"]/preceding-sibling::td[@class="name" and normalize-space(string(.))="${title}"]/a`,
              )[0].href;
            } else {
              url = (Zotero.Utilities as any).xpath(
                html,
                `//td[@class="name" and normalize-space(string(.))="${title}"]/a`,
              )[0].href;
            }

            url = url.replace(
              "/kns8/Detail",
              "https://kns.cnki.net/kcms/detail/detail.aspx",
            );
          } catch (error) {
            const popw = new Zotero.ProgressWindow();
            popw.changeHeadline("未找到文献, 或者遇到了网络问题！", "", "");
            popw.addDescription(`文献：${title}`);
            popw.show();
            popw.startCloseTimer(5 * 1000);

            return;
          }
          // @ts-ignore
          Zotero.HTTP.loadDocuments(url, async function (doc: any) {
            const translate = new Zotero.Translate.Web();
            translate.setDocument(doc);
            translate.setTranslator("5c95b67b-41c5-4f55-b71a-48d5d7183063");
            const items = await translate.translate({ libraryID: false });
            if (items.length == 0) return;
            updateINFO(items[0], ItemID);
          });
        } else if (lan == "en-US") {
          //英文条目
          if (doi != "") {
            const identifier = {
              itemType: "journalArticle",
              DOI: item.getField("DOI"),
            };
            const translate = new Zotero.Translate.Search();
            translate.setIdentifier(identifier);
            const translators = await translate.getTranslators();
            translate.setTranslator(translators);
            const newItems = await translate.translate({ libraryID: false });
            if (newItems.length == 0) continue;
            const newItem = newItems[0];

            function update(field: any) {
              const newFieldValue = newItem[field],
                oldFieldValue = item.getField(field);
              if (newFieldValue && newFieldValue !== oldFieldValue) {
                item.setField(field, newFieldValue);
              }
            }
            item.setCreators(newItem["creators"]);

            // 可根据下述网址增减需要更新的Field.
            // https://www.zotero.org/support/dev/client_coding/javascript_api/search_fields

            const fields = [
              "title",
              "publicationTitle",
              "journalAbbreviation",
              "volume",
              "issue",
              "date",
              "pages",
              "issue",
              "ISSN",
              "url",
              "abstractNote",
            ];

            for (const field of fields) {
              update(field);
            }

            await item.saveTx();
          }
        }
        n++;
        await Zotero.Promise.delay(1000 + Math.round(Math.random() * 1000)); // 暂停1s
      }
    }
    if (n > 0) {
      HelperExampleFactory.progressWindow(
        getString("upIfsSuccess", { args: { count: n } }),
        "success",
      );
      // Zotero.debug('okkkk' + getString('upIfsSuccess', { args: { count: n } }));
    } else {
      HelperExampleFactory.progressWindow(`${getString("upIfsFail")}`, "fail");
    }
    // var whiteSpace = HelperExampleFactory.whiteSpace();
    // HelperExampleFactory.progressWindow(`${n}${whiteSpace}${getString('upIfsSuccess')}`, 'success')
  }

  @example
  static exampleShortcutConflictionCallback() {
    return;
    // const conflictionGroups = ztoolkit.Shortcut.checkAllKeyConflicting();
    // new ztoolkit.ProgressWindow("Check Key Confliction")
    //   .createLine({
    //     text: `${conflictionGroups.length} groups of confliction keys found. Details are in the debug output/console.`,
    //   })
    //   .show(-1);
    // ztoolkit.log(
    //   "Conflictions:",
    //   conflictionGroups,
    //   "All keys:",
    //   ztoolkit.Shortcut.getAll()
    // );
  }
}

export class UIExampleFactory {
  // 保存 Zotero.MenuManager.registerMenu 返回的注册 ID，供 onShutdown 注销
  static menuRegistrationIDs: string[] = [];
  // 防止多主窗口场景下重复注册菜单（registerMenu 是全局 API）
  static menuRegistered = false;
  // 保存 Zotero.ItemTreeManager.registerColumn 返回的 dataKey
  static extraColumnRegistrationKeys: Record<string, string> = {};
  // 防止启动和首选项事件同时触发列注册
  static extraColumnRegistrationPromise?: Promise<void>;
  // 统一注册右键菜单与 Tools 菜单；多主窗口只注册一次
  static registerAllMenus() {
    if (UIExampleFactory.menuRegistered) return;
    UIExampleFactory.registerRightClickMenuItem();
    UIExampleFactory.registerWindowMenuWithSeprator();
    UIExampleFactory.menuRegistered = true;
  }
  // 注销本插件注册的全部 Zotero 菜单（卸载时调用）
  static unregisterAllMenus() {
    for (const id of UIExampleFactory.menuRegistrationIDs) {
      try {
        Zotero.MenuManager.unregisterMenu(id);
      } catch (e) {
        // 即使个别注销失败也不阻塞流程
      }
    }
    UIExampleFactory.menuRegistrationIDs = [];
    UIExampleFactory.menuRegistered = false;
  }
  // 是否显示菜单函数 类型为期刊才显示可用
  // 判断分类是否可以执行 upifs/upmeta 操作（原 displayColMenuitem 内逻辑，
  // 新 API 下在每个菜单项的 onShowing 中调用）
  static canUpdateCol(collections: Zotero.Collection[], kind: "ifs" | "meta") {
    if (!collections || collections.length === 0) return false;
    // 如果是正常分类才显示
    const items = collections.flatMap((c) => c.getChildItems());
    if (kind === "ifs") {
      return items.some((item: Zotero.Item) =>
        UIExampleFactory.checkItem(item),
      ); // 检查是否为期刊或会议论文
    }
    return items.some((item: Zotero.Item) =>
      UIExampleFactory.checkItemMeta(item),
    ); // 更新元数据 中文有题目，英文检查是否有DOI
  }

  // 检查条目是否符合 是否为期刊
  static checkItem(item: Zotero.Item) {
    if (item && !item.isNote()) {
      if (item.isRegularItem()) {
        // not an attachment already
        if (
          Zotero.ItemTypes.getName(item.itemTypeID) == "journalArticle" || // 文献类型为期刊
          Zotero.ItemTypes.getName(item.itemTypeID) == "conferencePaper"
        ) {
          return true;
        }
      }
    }
  }

  // 检查条目元数据是否符合 英文必须有DOI
  static checkItemMeta(item: Zotero.Item) {
    const pattern = new RegExp("[\u4E00-\u9FA5]+");
    if (item && !item.isNote()) {
      if (item.isRegularItem()) {
        // not an attachment already
        const title: any = item.getField("title");
        const doi = item.getField("DOI");
        const lan = pattern.test(title) ? "zh-CN" : "en-US";
        if (
          Zotero.ItemTypes.getName(item.itemTypeID) == "journalArticle" // 文献类型必须为期刊
        ) {
          if (lan == "zh-CN") {
            //中文条目
            return title == "" ? false : true; // 题目为空时不能更新中文
          } else if (lan == "en-US") {
            //英文条目
            return doi == "" ? false : true; // 英文DOI为空时不能更新英文
          }
        }
      }
    }
  }

  /*
  @example
  static registerStyleSheet() {
    const styles = ztoolkit.UI.createElement(document, "link", {
      properties: {
        type: "text/css",
        rel: "stylesheet",
        href: `chrome://${config.addonRef}/content/zoteroPane.css`,
      },
    });
    document.documentElement.appendChild(styles);
    document
      .getElementById("zotero-item-pane-content")
      ?.classList.add("makeItRed");
  }
*/

  // 右键菜单
  @example
  static registerRightClickMenuItem() {
    const menuIconUpIFs = `chrome://${config.addonRef}/content/icons/favicon@0.5x.png`;
    const menuIconUpMeta = `chrome://${config.addonRef}/content/icons/upmeta.png`;
    const addonRef = config.addonRef;
    const pluginID = config.addonID;

    // item 右键：更新期刊信息 / 更新元数据
    // 注意：main/library/item 是 grouped target，顶层不允许 separator（Zotero 自动加分隔）。
    const itemID = Zotero.MenuManager.registerMenu({
      menuID: `${addonRef}-item-menu`,
      pluginID,
      target: "main/library/item",
      menus: [
        {
          menuType: "menuitem",
          l10nID: `${addonRef}-upifs`,
          icon: menuIconUpIFs,
          onCommand: (ev: any, context: any) =>
            KeyExampleFactory.setExtraItems(getMenuContextItems(context)),
          onShowing: (ev: any, context: any) => {
            const items = getMenuContextItems(context);
            context.setEnabled(
              items.some((item: Zotero.Item) =>
                UIExampleFactory.checkItem(item),
              ),
            );
          },
        },
        {
          menuType: "menuitem",
          l10nID: `${addonRef}-upmeta`,
          icon: menuIconUpMeta,
          onCommand: (ev: any, context: any) =>
            KeyExampleFactory.upMetaItems(getMenuContextItems(context)),
          onShowing: (ev: any, context: any) => {
            const items = getMenuContextItems(context);
            context.setEnabled(
              items.some((item: Zotero.Item) =>
                UIExampleFactory.checkItemMeta(item),
              ),
            );
          },
        },
      ],
    });
    if (itemID) this.menuRegistrationIDs.push(itemID);

    // collection 右键：更新期刊信息 / 更新元数据
    const collectionID = Zotero.MenuManager.registerMenu({
      menuID: `${addonRef}-collection-menu`,
      pluginID,
      target: "main/library/collection",
      menus: [
        {
          menuType: "menuitem",
          l10nID: `${addonRef}-upifs`,
          icon: menuIconUpIFs,
          onCommand: (ev: any, context: any) =>
            KeyExampleFactory.setExtraCol(getContextCollections(context)),
          onShowing: (ev: any, context: any) => {
            const collections = getContextCollections(context);
            context.setEnabled(
              UIExampleFactory.canUpdateCol(collections, "ifs"),
            );
          },
        },
        {
          menuType: "menuitem",
          l10nID: `${addonRef}-upmeta`,
          icon: menuIconUpMeta,
          onCommand: (ev: any, context: any) =>
            KeyExampleFactory.upMetaCol(getContextCollections(context)),
          onShowing: (ev: any, context: any) => {
            const collections = getContextCollections(context);
            context.setEnabled(
              UIExampleFactory.canUpdateCol(collections, "meta"),
            );
          },
        },
      ],
    });
    if (collectionID) this.menuRegistrationIDs.push(collectionID);
  }
  // @example
  // static registerRightClickMenuPopup() {
  //   ztoolkit.Menu.register(
  //     "item",
  //     {
  //       tag: "menu",
  //       label: getString("menupopup-label"),
  //       children: [
  //         {
  //           tag: "menuitem",
  //           label: getString("menuitem-submenulabel"),
  //           oncommand: "alert('Hello World! Sub Menuitem.')",
  //         },
  //       ],
  //     },
  //     "before",
  //     document.querySelector(
  //       "#zotero-itemmenu-addontemplate-test"
  //     ) as XUL.MenuItem
  //   );
  // }

  @example //Tools菜单
  static registerWindowMenuWithSeprator() {
    const menuIconUpIFs = `chrome://${config.addonRef}/content/icons/favicon@0.5x.png`;
    const addonRef = config.addonRef;
    const pluginID = config.addonID;

    // main/menubar/tools 非 grouped target，顶层可含 separator。
    const id = Zotero.MenuManager.registerMenu({
      menuID: `${addonRef}-tools-menu`,
      pluginID,
      target: "main/menubar/tools",
      menus: [
        { menuType: "separator" },
        {
          // 工具箱子菜单
          menuType: "submenu",
          l10nID: `${addonRef}-toolbox`,
          icon: menuIconUpIFs,
          menus: [
            // Author Bold and/ or Asterisk 作者加粗加星
            {
              menuType: "menuitem",
              l10nID: `${addonRef}-auBoldStar`,
              onCommand: (ev: any, context: any) =>
                HelperExampleFactory.dialogAuProcess(
                  getMenuContextItems(context),
                  getMenuEventWindow(ev),
                ),
              onShowing: (ev: any, context: any) =>
                context.setVisible(Boolean(getPref(`bold.star`))),
            },
            // Clean Author Bold 清除作者加粗
            {
              menuType: "menuitem",
              l10nID: `${addonRef}-cleanBold`,
              onCommand: (ev: any, context: any) =>
                HelperExampleFactory.cleanBold(getMenuContextItems(context)),
              onShowing: (ev: any, context: any) =>
                context.setVisible(Boolean(getPref(`remove.bold`))),
            },
            // Clean Author Asterisk清除作者加星
            {
              menuType: "menuitem",
              l10nID: `${addonRef}-cleanStar`,
              onCommand: (ev: any, context: any) =>
                HelperExampleFactory.cleanStar(getMenuContextItems(context)),
              onShowing: (ev: any, context: any) =>
                context.setVisible(Boolean(getPref(`remove.star`))),
            },
            // Clean Author Bold and Asterisk 清除作者加粗加星
            {
              menuType: "menuitem",
              l10nID: `${addonRef}-cleanBoldStar`,
              onCommand: (ev: any, context: any) =>
                HelperExampleFactory.cleanBoldAndStar(getMenuContextItems(context)),
              onShowing: (ev: any, context: any) =>
                context.setVisible(Boolean(getPref(`remove.bold.star`))),
            },
            // Change Author Name to Title Case 更改作者大小写
            {
              menuType: "menuitem",
              l10nID: `${addonRef}-chAuTitle`,
              onCommand: (ev: any, context: any) =>
                HelperExampleFactory.changAuthorCase(getMenuContextItems(context)),
              onShowing: (ev: any, context: any) =>
                context.setVisible(Boolean(getPref(`chang.author.case`))),
            },
            // Swap Authors First and Last Name 交换作者姓和名
            {
              menuType: "menuitem",
              l10nID: `${addonRef}-swapAuName`,
              onCommand: (ev: any, context: any) =>
                HelperExampleFactory.swapAuthorName(getMenuContextItems(context)),
              onShowing: (ev: any, context: any) =>
                context.setVisible(Boolean(getPref(`swap.author`))),
            },
            {
              menuType: "separator",
              onShowing: (ev: any, context: any) =>
                context.setVisible(Boolean(getPref(`sep1`))),
            },
            // Change Title to Sentense Case 条目题目大小写
            {
              menuType: "menuitem",
              l10nID: `${addonRef}-chTitleCase`,
              onCommand: (ev: any, context: any) =>
                HelperExampleFactory.chanItemTitleCase(getMenuContextItems(context)),
              onShowing: (ev: any, context: any) =>
                context.setVisible(Boolean(getPref(`chang.title`))),
            },
            // Item Title Find and Replace 条目题目查找替换
            {
              menuType: "menuitem",
              l10nID: `${addonRef}-itemTitleFindReplace`,
              onCommand: (ev: any, context: any) =>
                HelperExampleFactory.dialogItemTitleProcess(
                  getMenuContextItems(context),
                  getMenuEventWindow(ev),
                ),
              onShowing: (ev: any, context: any) =>
                context.setVisible(
                  Boolean(getPref(`item.title.find.replace`)),
                ),
            },
            // Change Publication Title Case 更改期刊大小写
            {
              menuType: "menuitem",
              l10nID: `${addonRef}-chPubTitleCase`,
              onCommand: (ev: any, context: any) =>
                HelperExampleFactory.chPubTitleCase(getMenuContextItems(context)),
              onShowing: (ev: any, context: any) =>
                context.setVisible(
                  Boolean(getPref(`chang.pub.title.case`)),
                ),
            },
            // Change Publication Title
            {
              menuType: "menuitem",
              l10nID: `${addonRef}-chPubTitle`,
              onCommand: (ev: any, context: any) =>
                HelperExampleFactory.dialogChPubTitle(
                  getMenuContextItems(context),
                  getMenuEventWindow(ev),
                ),
              onShowing: (ev: any, context: any) =>
                context.setVisible(Boolean(getPref(`chang.pub.title`))),
            },
            {
              menuType: "separator",
              onShowing: (ev: any, context: any) =>
                context.setVisible(Boolean(getPref(`sep2`))),
            },
            // Show Profile Directory
            {
              menuType: "menuitem",
              l10nID: `${addonRef}-showProfile`,
              onCommand: (ev: any, context: any) =>
                HelperExampleFactory.progressWindow(
                  // @ts-ignore - Plugin instance is not typed
                  `${getString("proDir")} ${Zotero.Profile.dir}`,
                  "success",
                ),
              onShowing: (ev: any, context: any) =>
                context.setVisible(Boolean(getPref(`show.profile.dir`))),
            },
            // Show Data Directory
            {
              menuType: "menuitem",
              l10nID: `${addonRef}-showData`,
              onCommand: (ev: any, context: any) =>
                HelperExampleFactory.progressWindow(
                  `${getString("dataDir")} ${Zotero.DataDirectory.dir}`,
                  "success",
                ),
              onShowing: (ev: any, context: any) =>
                context.setVisible(Boolean(getPref(`show.data.dir`))),
            },
          ],
        },
        {
          // 清除自定义字段
          menuType: "menuitem",
          l10nID: `${addonRef}-cleanExtra`,
          icon: menuIconUpIFs,
          onCommand: (ev: any, context: any) =>
            HelperExampleFactory.emptyExtra(
              getMenuContextItems(context),
              getMenuEventWindow(ev),
            ),
        },
      ],
    });
    if (id) this.menuRegistrationIDs.push(id);
  }

  // @example
  //添加工具栏按钮
  // static refreshButton() {
  //   document.getElementById('zotero-collections-toolbar')?.appendChild( // 添加工具栏按钮
  //     ztoolkit.UI.createElement(document, 'toolbarbutton', {
  //       id: 'refresh-toolbar-button',
  //       classList: ['zotero-tb-button'],
  //       attributes: { tooltiptext: 'refrsh item tree' },
  //       styles: {
  //         'list-style-image': 'url("chrome://greenfrog/content/icons/favicon@0.5x.png");',
  //       },
  //       listeners: [{ type: 'command', listener: Zotero.greenfrog.hooks.setExtraColumn }]
  //     })
  //   );
  // var _window: Window = Zotero.getMainWindow();
  // var tool_button = _window.document.createElement("toolbarbutton");
  // tool_button.id = "zotero-tb-tara";
  // tool_button.setAttribute("type", "button");
  // tool_button.className = "zotero-tb-button";
  // tool_button.style["list-style-image"] =
  //   "url('chrome://greenfrog/content/icons/favicon@0.5x.png')";

  // document
  //   .querySelector("#zotero-collections-toolbar")
  //   .appendChild(tool_button);
  // }
  @example
  // 当更新期刊禁用时，禁用期刊是否带点选项
  static disableUppJourAbbDot() {
    const cbUpJourAbbDot = addon.data.prefs!.window.document.getElementById(
      `zotero-prefpane-${config.addonRef}-update-abbr-dot`,
    );
    const upAbbr = getPref(`update.abbr`);
    // HelperExampleFactory.progressWindow(`${upAbbr} check`, 'default');
    cbUpJourAbbDot?.setAttribute("disabled", String(!upAbbr)); // 当更新期刊禁用时，禁用期刊是否带点选项
    //
    //
  }

  @example //注册多余列
  static async registerExtraColumn() {
    if (UIExampleFactory.extraColumnRegistrationPromise) {
      return UIExampleFactory.extraColumnRegistrationPromise;
    }

    const registrationPromise = (async () => {
    const columnConfig: Record<
      string,
      {
        pref?: string;
        dataKey?: string;
        field?: string;
        registeredKey?: string;
      }
    > = {
      jcr: {
        pref: "jcr.qu",
        dataKey: "JCR",
        field: "JCR分区",
      },
      basic: {
        dataKey: "CASBasic",
        field: "中科院分区基础版",
      },
      updated: {
        dataKey: "CASUp",
        field: "中科院分区升级版",
      },
      ifs: {
        pref: "sci.if",
        dataKey: "IF",
        field: "影响因子",
      },
      if5: {
        pref: "sci.if5",
        dataKey: "IF5",
        field: "5年影响因子",
      },
      eii: {
        pref: "ei",
        dataKey: "EI",
        field: "EI",
      },
      sciUpTop: {
        pref: "sci.up.top",
        field: "中科院升级版Top分区",
      },
      sciUpSmall: {
        pref: "sci.up.small",
        field: "中科院升级版小类分区",
      },
      chjcscd: {
        dataKey: "CSCD",
        field: "CSCD",
      },
      pkucore: {
        pref: "pku.core",
        dataKey: "PKUCore",
        field: "中文核心期刊/北大核心",
      },
      njucore: {
        pref: "nju.core",
        dataKey: "CSSCI",
        field: "CSSCI/南大核心",
      },
      scicore: {
        pref: "sci.core",
        dataKey: "SCICore",
        field: "中国科技核心期刊",
      },
      ssci: {
        dataKey: "SSCI",
        field: "SSCI",
      },
      ajg: {
        dataKey: "AJG",
        field: "AJG",
      },
      utd24: {
        dataKey: "UTD24",
        field: "UTD24",
      },
      ft50: {
        dataKey: "FT50",
        field: "FT50",
      },
      ccf: {
        dataKey: "CCF",
        field: "CCF",
      },
      fms: {
        dataKey: "FMS",
        field: "FMS",
      },
      jci: {
        dataKey: "JCI",
        field: "JCI",
      },
      ahci: {
        dataKey: "AHCI",
        field: "AHCI",
      },
      sciwarn: {
        field: "中科院预警",
      },
      esi: {},
      xr: {
        field: "新锐分区",
      },
      xrTop: {
        field: "新锐Top分区",
      },
      xrSmall: {
        field: "新锐小类分区",
      },
      xrWarn: {
        field: "新锐预警",
      },
      compoundIFs: {
        pref: "com.if",
        dataKey: "compoundIF",
        field: "复合影响因子",
      },
      comprehensiveIFs: {
        pref: "agg.if",
        dataKey: "comprehensiveIF",
        field: "综合影响因子",
      },
      // 大学期刊分类
      swufe: {
        field: "西南财经大学",
      },
      cufe: {
        field: "中央财经大学",
      },
      uibe: {
        field: "对外经济贸易大学",
      },
      sdufe: {
        field: "山东财经大学",
      },
      xdu: {
        field: "西安电子科技大学",
      },
      swjtu: {
        field: "西南交通大学",
      },
      ruc: {
        field: "中国人民大学",
      },
      xmu: {
        field: "厦门大学",
      },
      sjtu: {
        field: "上海交通大学",
      },
      fdu: {
        field: "复旦大学",
      },
      hhu: {
        field: "河海大学",
      },
      scu: {
        field: "四川大学",
      },
      cqu: {
        field: "重庆大学",
      },
      nju: {
        field: "南京大学",
      },
      xju: {
        field: "新疆大学",
      },
      cug: {
        field: "中国地质大学",
      },
      cju: {
        field: "长江大学",
      },
      zju: {
        field: "浙江大学",
      },
      cpu: {
        field: "中国药科大学",
      },
      njauCoreShow: {
        pref: "njau.core",
        dataKey: "njauCore",
        field: "南农核心",
      },
      njauJourShow: {
        pref: "njau.core",
        dataKey: "njauJour",
        field: "南农高质量",
      },
      // 自定义数据集 custom dataset
      clsci: {
        field: "CLSCI",
      },
      ami: {
        field: "AMI",
      },
      nssf: {
        field: "NSSF",
      },
      swupl: {
        field: "SWUPL",
      },
      Scopus: {},
      ABDC: {},
      HX: {},
      CoreRankings: {},
      ESCI: {},
      predatoryReports: {},
      summary: {
        field: "总结",
      },
    };

    for (const key in columnConfig) {
      const opt = columnConfig[key];
      const dataKey = opt.dataKey || key;
      const registeredKey =
        UIExampleFactory.extraColumnRegistrationKeys[key] ||
        `${config.addonID}-${dataKey}`;
      if (getPref(opt.pref || key)) {
        if (Zotero.ItemTreeManager.isCustomColumn(registeredKey)) {
          UIExampleFactory.extraColumnRegistrationKeys[key] = registeredKey;
          continue;
        }
        const result = await Zotero.ItemTreeManager.registerColumn({
          dataKey,
          label: getString(dataKey),
          pluginID: config.addonID,
          zoteroPersist: ["width", "hidden", "sortDirection"],
          dataProvider: (item) => {
            return (
              ztoolkit.ExtraField.getExtraField(item, opt.field || key) || ""
            );
          },
        });
        if (result) {
          UIExampleFactory.extraColumnRegistrationKeys[key] = result;
        }
      } else {
        if (Zotero.ItemTreeManager.isCustomColumn(registeredKey)) {
          Zotero.ItemTreeManager.unregisterColumn(registeredKey);
        }
        delete UIExampleFactory.extraColumnRegistrationKeys[key];
      }
    }
    })();

    UIExampleFactory.extraColumnRegistrationPromise = registrationPromise;
    try {
      await registrationPromise;
    } finally {
      if (
        UIExampleFactory.extraColumnRegistrationPromise ===
        registrationPromise
      ) {
        UIExampleFactory.extraColumnRegistrationPromise = undefined;
      }
    }
  }

  static unregisterExtraColumns() {
    for (const registeredKey of Object.values(
      UIExampleFactory.extraColumnRegistrationKeys,
    )) {
      if (Zotero.ItemTreeManager.isCustomColumn(registeredKey)) {
        Zotero.ItemTreeManager.unregisterColumn(registeredKey);
      }
    }
    UIExampleFactory.extraColumnRegistrationKeys = {};
  }

  // @example
  // static async registerExtraColumnWithCustomCell() {
  //   await ztoolkit.ItemTree.register(
  //     // "test2",
  //     // "custom column",
  //     "JCR",
  //     "JCR",
  //     (
  //       field: string,
  //       unformatted: boolean,
  //       includeBaseMapped: boolean,
  //       item: Zotero.Item
  //     ) => {
  //       // return String(item.id);
  //       var jcr = ztoolkit.ExtraField.getExtraField(item, 'JCR分区')
  //       return String(jcr == undefined ? '' : jcr);
  //     },
  //     // {
  //     //   renderCellHook(index, data, column) {
  //     //     const span = document.createElementNS(
  //     //       "http://www.w3.org/1999/xhtml",
  //     //       "span"
  //     //     );
  //     //     span.style.background = "#0dd068";
  //     //     span.innerText = "⭐" + data;
  //     //     return span;
  //     //   },
  //     // }
  //   );
  // }
  /*
    @example
    static async registerCustomCellRenderer() {
      await ztoolkit.ItemTree.addRenderCellHook(
        "title",
        (index: number, data: string, column: any, original: Function) => {
          const span = original(index, data, column) as HTMLSpanElement;
          span.style.background = "rgb(30, 30, 30)";
          span.style.color = "rgb(156, 220, 240)";
          return span;
        }
      );
      // @ts-ignore
      // This is a private method. Make it public in toolkit.
      await ztoolkit.ItemTree.refresh();
    }

    @example
    static registerLibraryTabPanel() {
      const tabId = ztoolkit.LibraryTabPanel.register(
        getString("tabpanel-lib-tab-label"),
        (panel: XUL.Element, win: Window) => {
          const elem = ztoolkit.UI.createElement(win.document, "vbox", {
            children: [
              {
                tag: "h2",
                properties: {
                  innerText: "Hello World!",
                },
              },
              {
                tag: "div",
                properties: {
                  innerText: "This is a library tab.",
                },
              },
              {
                tag: "button",
                namespace: "html",
                properties: {
                  innerText: "Unregister",
                },
                listeners: [
                  {
                    type: "click",
                    listener: () => {
                      ztoolkit.LibraryTabPanel.unregister(tabId);
                    },
                  },
                ],
              },
            ],
          });
          panel.append(elem);
        },
        {
          targetIndex: 1,
        }
      );
    }

    @example
    static async registerReaderTabPanel() {
      const tabId = await ztoolkit.ReaderTabPanel.register(
        getString("tabpanel-reader-tab-label"),
        (
          panel: XUL.TabPanel | undefined,
          deck: XUL.Deck,
          win: Window,
          reader: _ZoteroTypes.ReaderInstance
        ) => {
          if (!panel) {
            ztoolkit.log(
              "This reader do not have right-side bar. Adding reader tab skipped."
            );
            return;
          }
          ztoolkit.log(reader);
          const elem = ztoolkit.UI.createElement(win.document, "vbox", {
            id: `${config.addonRef}-${reader._instanceID}-extra-reader-tab-div`,
            // This is important! Don't create content for multiple times
            // ignoreIfExists: true,
            removeIfExists: true,
            children: [
              {
                tag: "h2",
                properties: {
                  innerText: "Hello World!",
                },
              },
              {
                tag: "div",
                properties: {
                  innerText: "This is a reader tab.",
                },
              },
              {
                tag: "div",
                properties: {
                  innerText: `Reader: ${reader._title.slice(0, 20)}`,
                },
              },
              {
                tag: "div",
                properties: {
                  innerText: `itemID: ${reader.itemID}.`,
                },
              },
              {
                tag: "button",
                namespace: "html",
                properties: {
                  innerText: "Unregister",
                },
                listeners: [
                  {
                    type: "click",
                    listener: () => {
                      ztoolkit.ReaderTabPanel.unregister(tabId);
                    },
                  },
                ],
              },
            ],
          });
          panel.append(elem);
        },
        {
          targetIndex: 1,
        }
      );
    }
    */
}

/*
export class PromptExampleFactory {

  @example
  static registerAlertPromptExample() {
    ztoolkit.Prompt.register([
      {
        name: "Template Test",
        label: "Plugin Template",
        callback(prompt) {
          ztoolkit.getGlobal("alert")("Command triggered!");
        },
      },
    ]);
  }
}

*/
export class HelperExampleFactory {
  // 生成空格，如果是中文是无空格，英文为空格
  static whiteSpace() {
    const lanUI = Zotero.Prefs.get("intl.locale.requested"); // 得到当前Zotero界面语言
    let whiteSpace = " ";
    if (lanUI == "zh-CN") {
      whiteSpace = "";
    }
    return whiteSpace;
  }

  static async emptyExtra(items: Zotero.Item[], parentWindow?: Window) {
    if (items.length == 0) {
      const alertInfo = getString("zeroItem");
      this.progressWindow(alertInfo, "fail", parentWindow);
      return;
    } else {
      const truthBeTold = parentWindow
        ? parentWindow.confirm(getString("cleanExtraAlt"))
        : window.confirm(getString("cleanExtraAlt"));
      if (truthBeTold) {
        for (const item of items) {
          if (item.isRegularItem() && !(item instanceof Zotero.Collection)) {
            try {
              item.setField("extra", "");
              item.save();
            } catch (error) {
              Zotero.debug("Extra清空失败！");
            }
          }
        }
        const alertInfo = getString("cleanExtraSuc");
        HelperExampleFactory.progressWindow(alertInfo, "success", parentWindow);
      }
    }
  }

  // 更改期刊名称
  // static async chPubTitle(searchText: string, repText: string) {
  //   new ztoolkit.ProgressWindow(config.addonName)
  //     .createLine({
  //       text: 'find:' + searchText + 'replace:' + repText,
  //       type: "success",
  //       progress: 100,
  //     })
  //     .show();
  // }

  // 更改期刊名称
  static async chPubTitle(
    oldTitle: string,
    newTitle: string,
    selectedItems: Zotero.Item[],
  ) {
    // var oldTitle = document.getElementById('id-updateifs-old-title-textbox').value.trim();
    // var newTitle = document.getElementById('id-updateifs-new-title-textbox').value.trim();
    // 如果新或老题目为空则提示
    let alertInfo: string;
    if (oldTitle == "" || newTitle == "") {
      alertInfo = getString("pubTitleEmpty");
      HelperExampleFactory.progressWindow(alertInfo, "fail");
    } else {
      const items = KeyExampleFactory.getSelectedItems(selectedItems);
      let n = 0;
      let itemOldTitle = "";
      if (items.length == 0) {
        alertInfo = getString("zeroItem");
        this.progressWindow(alertInfo, "fail");
        return;
      } else {
        for (const item of items) {
          itemOldTitle = (item.getField("publicationTitle") as any).trim(); //原题目
          if (oldTitle == itemOldTitle) {
            //如果和输入的相等则替换
            item.setField("publicationTitle", newTitle);
            await item.saveTx();
            n++;
          }
        }
        const statusInfo = n == 0 ? "fail" : "success";
        const whiteSpace = HelperExampleFactory.whiteSpace();
        alertInfo = n + whiteSpace + getString("successPubTitle");
        HelperExampleFactory.progressWindow(alertInfo, statusInfo);
      }
    }
  }

  // 更改期刊大小写
  static async chPubTitleCase(items: Zotero.Item[]) {
    const whiteSpace = HelperExampleFactory.whiteSpace();
    let n = 0;
    let newPubTitle = "";
    let alertInfo: string;
    if (items.length == 0) {
      alertInfo = getString("zeroItem");
      this.progressWindow(alertInfo, "fail");
      return;
    } else {
      HelperExampleFactory.chanItemTitleCaseDo(items);
      for (const item of items) {
        const oldPubTitle = item.getField("publicationTitle").trim(); //原题目
        newPubTitle = HelperExampleFactory.titleCase(oldPubTitle) //转为词首字母大写
          .replace(" And ", " and ") // 替换And
          .replace(" For ", " for ") // 替换For
          .replace(" In ", " in ") // 替换In
          .replace(" Of ", " of ") // 替换Of
          .replace("Plos One", "PLOS ONE")
          .replace("Plos", "PLOS")
          .replace("Msystems", "mSystems")
          .replace("Lwt", "LWT")
          .replace("LWT-food", "LWT-Food")
          .replace("LWT - food", "LWT - Food")
          .replace("Ieee", "IEEE")
          .replace("Gida", "GIDA")
          .replace("Pnas", "PNAS")
          .replace("Iscience", "iScience");
        item.setField("publicationTitle", newPubTitle);
        await item.saveTx();
        n++;
      }
      const statusInfo = n == 0 ? "fail" : "success";
      // var itemNo = n > 1 ? 'success.pub.title.mul' : 'success.pub.title.sig';
      alertInfo = n + whiteSpace + getString("successPubTitleCase");
      this.progressWindow(alertInfo, statusInfo);
    }
  }

  // 将题目改为句首字母大写
  @example
  static async chanItemTitleCase(items: Zotero.Item[]) {
    const whiteSpace = HelperExampleFactory.whiteSpace();
    let n = 0;

    let alertInfo: string;
    if (items.length == 0) {
      alertInfo = getString("zeroItem");
      this.progressWindow(alertInfo, "fail");
      return;
    } else {
      n = await HelperExampleFactory.chanItemTitleCaseDo(items);
      // for (let item of items) {

      //   var title = item.getField('title');
      //   if (HelperExampleFactory.detectUpCase(title)) {//如果条目题目全部为大写，转换并提醒
      //     title = HelperExampleFactory.titleCase(title); // 转换为单词首字母大写
      //     alertInfo = getString('allUpcase');
      //     HelperExampleFactory.progressWindow(alertInfo, 'infomation');
      //   }

      //   var new_title = title.replace(/\b([A-Z][a-z0-9]+|A)\b/g, function (x: any) { return x.toLowerCase(); });
      //   new_title = new_title.replace(/(^|\?\s*)[a-z]/, function (x: any) { return x.toUpperCase(); }).
      //     replace('china', 'China'). // 替换china  代码来源于fredericky123，感谢。
      //     replace('chinese', 'Chinese'). // 替换chinese
      //     replace('america', 'America'). // 替换america
      //     replace('english', 'English'). // 替换english
      //     replace('england', 'England'). // 替换england
      //     replace('3d', '3D').
      //     replace('india', 'India'). // 替换india
      //     replace('dpph', 'DPPH'). // 专有名词
      //     replace('abts', 'ABTS'). // 专有名词
      //     //20220510 增加冒号后面为大写字母
      //     // https://stackoverflow.com/questions/72180052/regexp-match-and-replace-to-its-uppercase-in-javascript#72180194
      //     replace(/：|:\s*\w/, (fullMatch: string) => fullMatch.toUpperCase()); //匹配冒号后面的空格及一个字母，并转为大写
      //   n++;
      //   item.setField('title', new_title);
      //   await item.saveTx();
      // }
    }
    const statusInfo = n == 0 ? "fail" : "success";
    alertInfo = n + whiteSpace + getString("successItemTitleCase");
    this.progressWindow(alertInfo, statusInfo);
  }

  // 将题目改为句首字母大写 具体执行函数
  @example
  static async chanItemTitleCaseDo(items: any) {
    let n = 0;
    // var whiteSpace = HelperExampleFactory.whiteSpace();

    for (const item of items) {
      let title = item.getField("title");
      if (HelperExampleFactory.detectUpCase(title)) {
        //如果条目题目全部为大写，转换并提醒
        title = HelperExampleFactory.titleCase(title); // 转换为单词首字母大写
        const alertInfo = getString("allUpcase");
        HelperExampleFactory.progressWindow(alertInfo, "infomation");
      }

      // var new_title = title.replace(/\b([A-Z][a-z0-9]+|A)\b/g, function (x: any) { return x.toLowerCase(); });

      // new_title = new_title.replace(/(^|\?\s*)[a-z]/, function (x: any) { return x.toUpperCase(); }).
      const new_title = Zotero.Utilities.sentenceCase(title) // 调用官方接口，转为句首字母大写
        .replace("china", "China") // 替换china  代码来源于fredericky123，感谢。
        .replace("chinese", "Chinese") // 替换chinese
        .replace("america", "America") // 替换america
        .replace("english", "English") // 替换english
        .replace("england", "England") // 替换england
        .replace("3d", "3D")
        .replace("india", "India") // 替换india
        .replace("dpph", "DPPH") // 专有名词
        .replace("abts", "ABTS") // 专有名词
        .replace("h2", "H2") // 专有名词
        // replace(' ni', ' Ni'). // 专有名词
        //20220510 增加冒号后面为大写字母
        // https://stackoverflow.com/questions/72180052/regexp-match-and-replace-to-its-uppercase-in-javascript#72180194
        .replace(/：|:\s*\w/, (fullMatch: string) => fullMatch.toUpperCase()); //匹配冒号后面的空格及一个字母，并转为大写
      n++;
      item.setField("title", new_title);
      await item.saveTx();
    }
    // var statusInfo = n == 0 ? 'fail' : 'success';
    // alertInfo = n + whiteSpace + getString('successItemTitleCase');
    // this.progressWindow(alertInfo, statusInfo);
    return n;
  }

  // 检查句子是否为全部大写
  static detectUpCase(word: string) {
    const arr_is_uppercase = [];
    for (const char of word) {
      if (char.charCodeAt(0) < 97) {
        arr_is_uppercase.push(1); // 是大写就加入 1
      } else {
        arr_is_uppercase.push(0); // 是小写就加入 0
      }
    }
    const uppercase_sum = arr_is_uppercase.reduce((x, y) => x + y);
    if (
      uppercase_sum === word.length // 全部为大写
    ) {
      return true;
    } else {
      return false;
    }
  }

  // 更新期刊缩写
  static async upJourAbb(item: Zotero.Item) {
    //
    // var items = ZoteroPane.getSelectedItems();
    // var item = items[0];

    // 得到期刊缩写设置
    // getPref(`add.update`);

    const upJourAbb = getPref(`update.abbr`);
    const dotAbb = getPref(`update.abbr.dot`);
    const enAbb = getPref(`en.abbr`);
    const chAbb = getPref(`ch.abbr`);

    const pattern = new RegExp("[\u4E00-\u9FA5]+");
    const title = String(item.getField("title"));
    const lan = pattern.test(title) ? "zh-CN" : "en-US"; // 得到条目语言
    // lan == 'en-US'英文条目
    // lan == 'zh-CN'中文条目

    // var lanItem = item.getField('language');

    // var enItem = /en|English/.test(lanItem as any)
    // var chItem = /ch|zh|中文|CN/.test(lanItem as any)

    const pubT = item.getField("publicationTitle");
    if (upJourAbb) {
      let jourAbbWithDot: any;
      try {
        jourAbbWithDot = await HelperExampleFactory.getJourAbb(pubT); // 得到带点和不带点的缩写
      } catch (e) {
        Zotero.debug("获取期刊缩写失败");
      }

      if (jourAbbWithDot == null) {
        // 得到带点和不带点的缩写, 尝试& 替换为 and
        try {
          jourAbbWithDot = await HelperExampleFactory.getJourAbb(
            (pubT as any).replace("&", "and"),
          ); // 得到带点和不带点的缩写
        } catch (e) {
          Zotero.debug("获取期刊缩写失败");
        }
      }

      if (jourAbbWithDot == null) {
        // 自定义的期刊缩写
        try {
          jourAbbWithDot = getAbbEx(pubT as any); // 得到带点和不带点的缩写
        } catch (e) {
          Zotero.debug("获取自定义期刊缩写失败");
        }
      }

      if (jourAbbWithDot == null) {
        // 得到带点和不带点的缩写, 尝试删除the空格
        try {
          jourAbbWithDot = await HelperExampleFactory.getJourAbb(
            (pubT as any).replace(/the\s/i, ""),
          ); // 得到带点和不带点的缩写
        } catch (e) {
          Zotero.debug("获取期刊缩写失败");
        }
      }

      if (jourAbbWithDot != null) {
        try {

          const jourAbb = dotAbb
            ? jourAbbWithDot
            : jourAbbWithDot.replace(/\./g,''); // 替换带点缩写中的点

          let abb = HelperExampleFactory.titleCase(jourAbb); //改为词首字母大写
          abb = abb
            .replace("Ieee", "IEEE") //替换IEEE
            .replace("Acs", "ACS") //替换ACS
            .replace("Aip", "AIP") //替换AIP
            .replace("Apl", "APL") //替换APL
            .replace("Avs", "AVS") //替换AVS
            .replace("Bmc", "BMC") //替换AVS
            .replace("Iet", "IET") //替换IET
            .replace("Rsc", "RSC") //替换RSC
            .replace("U S A", "USA") //删除空格
            .replace("U. S. A.", "U.S.A."); //删除空格
          item.setField("journalAbbreviation", abb);
        } catch (e) {
          return;
        }
        // 英文如果找不到缩写是否用全称代替
      } else {
        if (enAbb && lan == "en-US") {
          item.setField("journalAbbreviation", pubT);
          // 中文如果找不到缩 写是否用全称代替
        } else if (chAbb && lan == "zh-CN") {
          item.setField("journalAbbreviation", pubT);
        }
      }
    }
    //return jourAbbs
    item.saveTx();
  }

  // 得到期刊缩写 带点缩写 代码From @l0o0,感谢小林。
  static async getJourAbb(pubT: any) {
    // var pubT = (item.getField('publicationTitle') as any).replace('&', 'and');
    const resp = await Zotero.HTTP.request(
    "GET",
    `http://121.196.229.180:8080/v1/journals/abbreviation/${encodeURI(pubT)}`,
    {headers: {pluginID: "greenfrog@redleafnew.me"}}
);
    try{
      if (JSON.parse(resp.responseText)["data"]!=null){
      return JSON.parse(resp.responseText)["data"]["abb_with_dot"];
        } else {
          return null}
      } catch (e) {
      return;
    }

  }

  // 作者处理函数 加粗加星
  @example
  static async auProcess(
    author: string,
    process: string,
    selectedItems: Zotero.Item[],
  ) {
    const oldName = HelperExampleFactory.newNames(author, process)![0];
    const newFirstName = HelperExampleFactory.newNames(author, process)![1];
    const newLastName = HelperExampleFactory.newNames(author, process)![2];
    const newFieldMode = HelperExampleFactory.newNames(author, process)![3]; // 0: two-field, 1: one-field (with empty first name)
    const mergeedName = HelperExampleFactory.newNames(author, process)![4];
    const mergeedNameNew = HelperExampleFactory.newNames(author, process)![5];

    let rn = 0; //计数替换条目个数
    let alertInfo: string;
    //await Zotero.DB.executeTransaction(async function () {

    const items = KeyExampleFactory.getSelectedItems(selectedItems);
    if (items.length == 0) {
      // 如果没有选中条目则提示，中止
      alertInfo = getString("zeroItem");
      HelperExampleFactory.progressWindow(alertInfo, "fail");
    } else {
      for (const item of items) {
        const creators = item.getCreators();
        const newCreators = [];
        for (const creator of creators) {
          if (`${creator.firstName} ${creator.lastName}`.trim() == oldName) {
            (creator as any).firstName = newFirstName;
            (creator.lastName as any) = newLastName;
            (creator.fieldMode as any) = newFieldMode;
            rn++;
          }

          if (
            `${HelperExampleFactory.replaceBoldStar(creator.lastName as any)}`.trim() ==
            mergeedName
          ) {
            // 针对已经合并姓名的
            creator.firstName = "";
            (creator.lastName as any) = mergeedNameNew;
            (creator.fieldMode as any) = newFieldMode;
            rn++;
          }
          if (
            `${HelperExampleFactory.replaceBoldStar(creator.firstName as any)} ${HelperExampleFactory.replaceBoldStar(creator.lastName as any)}`.trim() ==
            oldName
          ) {
            (creator.firstName as any) = newFirstName;
            (creator.lastName as any) = newLastName;
            (creator.fieldMode as any) = newFieldMode;
            rn++;
          }
          newCreators.push(creator);
        }
        item.setCreators(newCreators);
        await item.save();
      }

      const whiteSpace = HelperExampleFactory.whiteSpace();
      const statusInfo = rn > 0 ? "success" : "fail";
      alertInfo = `${rn} ${whiteSpace} ${getString("authorChanged")}`;
      HelperExampleFactory.progressWindow(alertInfo, statusInfo);
    }
  }

  @example
  // 返回新的名字用以替换
  static newNames(authorName: any, boldStar: any) {
    const newName = [];
    let oldName = "";
    let newFirstName = "";
    let newLastName = "";
    // var reg = /[一-龟]/; // 匹配所有汉字
    const reg = new RegExp("[\u4E00-\u9FA5]+"); // 匹配所有汉字
    let mergeedName = "";
    let mergeedNameNew = "";
    let alertInfo = "";

    if (authorName == "") {
      // 如果作者为空时提示
      alertInfo = getString("authorEmpty");
      HelperExampleFactory.progressWindow(alertInfo, "fail");
    } else if (!/\s/.test(authorName)) {
      //检测输入的姓名中是否有空格,无空格提示
      alertInfo = getString("authorNoSpace");
      HelperExampleFactory.progressWindow(alertInfo, "fail");
    } else {
      const splitName: string[] = authorName.split(/\s/); // 用空格分为名和姓
      const firstName = splitName[1];
      const lastName = splitName[0];
      oldName = firstName + " " + lastName;
      Zotero.debug(reg.test(authorName) + ": ture 为中文");
      // 检测姓名是否为中文
      let newFieldMode = 1; // 1中文时为合并
      if (reg.test(authorName)) {
        // 为真时匹配到中文
        mergeedName = authorName.replace(/\s/, ""); // 中文姓名删除空格得到合并的姓名
      } else {
        newFieldMode = 0; // 0为拆分姓名，英文
        mergeedName = oldName; // 英文姓名与原姓名相同
      }

      switch (boldStar) {
        case "boldStar": // 加粗加星
          mergeedNameNew = "<b>" + mergeedName + "*</b>";
          newFirstName = "<b>" + firstName + "*</b>";
          newLastName = "<b>" + lastName + "</b>";
          if (reg.test(authorName)) {
            // 中文姓名
            newFirstName = "";
            newLastName = "<b>" + lastName + firstName + "*</b>";
          }
          break;
        case "bold": // 仅加粗
          mergeedNameNew = "<b>" + mergeedName + "</b>";
          newFirstName = "<b>" + firstName + "</b>";
          newLastName = "<b>" + lastName + "</b>";
          if (reg.test(authorName)) {
            // 中文姓名
            newFirstName = "";
            newLastName = "<b>" + lastName + firstName + "</b>";
          }
          break;
        case "star": // 加粗加星
          mergeedNameNew = mergeedName + "*";
          newFirstName = firstName + "*";
          newLastName = lastName;
          if (reg.test(authorName)) {
            // 中文姓名
            newFirstName = "";
            newLastName = lastName + firstName + "*";
          }
          break;
        case "n":
          break;
      }
      newName.push(
        oldName,
        newFirstName,
        newLastName,
        newFieldMode,
        mergeedName,
        mergeedNameNew,
      );
      return newName;
    }
  }
  @example
  //删除作者姓名中的粗体和星号标识
  static replaceBoldStar(auName: string) {
    return auName.replace(/<b>/g, "").replace(/<\/b>/g, "").replace(/\*/g, "");
  }

  // 清除加粗
  static async cleanBold(items: Zotero.Item[]) {
    let rn = 0;
    let alertInfo: string;
    if (items.length == 0) {
      // 如果没有选中条目则提示，中止
      alertInfo = getString("zeroItem");
      HelperExampleFactory.progressWindow(alertInfo, "fail");
      return;
    }
    for (const item of items) {
      const creators = item.getCreators();
      const newCreators = [];

      for (const creator of creators) {
        if (
          /<b>/.test(creator.firstName as any) ||
          /<b>/.test(creator.lastName as any)
        ) {
          // 是否包含<b>

          creator.firstName = creator
            .firstName!.replace(/<b>/g, "")
            .replace(/<\/b>/g, "");
          creator.lastName = creator
            .lastName!.replace(/<b>/g, "")
            .replace(/<\/b>/g, "");
          creator.fieldMode = creator.fieldMode;
          rn++;
        }
        newCreators.push(creator);
      }
      item.setCreators(newCreators);

      await item.saveTx();
    }
    const whiteSpace = HelperExampleFactory.whiteSpace();
    const statusInfo = rn > 0 ? "success" : "fail";
    alertInfo = `${rn} ${whiteSpace} ${getString("authorChanged")}`;
    HelperExampleFactory.progressWindow(alertInfo, statusInfo);
  }

  // 清除加星
  static async cleanStar(items: Zotero.Item[]) {
    let rn = 0;
    let alertInfo: string;
    if (items.length == 0) {
      // 如果没有选中条目则提示，中止
      alertInfo = getString("zeroItem");
      HelperExampleFactory.progressWindow(alertInfo, "fail");
      return;
    }
    for (const item of items) {
      const creators = item.getCreators();
      const newCreators = [];

      for (const creator of creators) {
        if (
          /\*/.test(creator.firstName as any) ||
          /\*/.test(creator.lastName as any)
        ) {
          creator.firstName = creator.firstName!.replace(/\*/g, "");
          creator.lastName = creator.lastName!.replace(/\*/g, "");
          creator.fieldMode = creator.fieldMode;
          rn++;
        }
        newCreators.push(creator);
      }
      item.setCreators(newCreators);

      // await item.save();
      await item.saveTx();
    }
    const whiteSpace = HelperExampleFactory.whiteSpace();
    const statusInfo = rn > 0 ? "success" : "fail";
    alertInfo = `${rn} ${whiteSpace} ${getString("authorChanged")}`;
    HelperExampleFactory.progressWindow(alertInfo, statusInfo);
  }

  // 清除加粗加星
  static async cleanBoldAndStar(items: Zotero.Item[]) {
    let rn = 0;
    let alertInfo: string;
    if (items.length == 0) {
      // 如果没有选中条目则提示，中止
      alertInfo = getString("zeroItem");
      HelperExampleFactory.progressWindow(alertInfo, "fail");
      return;
    }
    for (const item of items) {
      const creators = item.getCreators();
      const newCreators = [];

      for (const creator of creators) {
        if (
          /<b>/.test(creator.firstName as any) ||
          /<b>/.test(creator.lastName as any) ||
          /\*/.test(creator.firstName as any) ||
          /\*/.test(creator.lastName as any)
        ) {
          // 是否包含<b>

          creator.firstName = creator
            .firstName!.replace(/<b>/g, "")
            .replace(/<\/b>/g, "")
            .replace(/\*/g, "");
          creator.lastName = creator
            .lastName!.replace(/<b>/g, "")
            .replace(/<\/b>/g, "")
            .replace(/\*/g, "");

          creator.fieldMode = creator.fieldMode;
          rn++;
        }
        newCreators.push(creator);
      }
      item.setCreators(newCreators);

      await item.saveTx();
    }
    const whiteSpace = HelperExampleFactory.whiteSpace();
    const statusInfo = rn > 0 ? "success" : "fail";
    alertInfo = `${rn} ${whiteSpace} ${getString("authorChanged")}`;
    HelperExampleFactory.progressWindow(alertInfo, statusInfo);
  }

  @example
  // 交换作者姓和名
  static async swapAuthorName(items: Zotero.Item[]) {
    let rn = 0; //计数替换条目个数
    let alertInfo: string;
    //var newFieldMode = 0; // 0: two-field, 1: one-field (with empty first name)
    if (items.length == 0) {
      // 如果没有选中条目则提示，中止
      alertInfo = getString("zeroItem");
      HelperExampleFactory.progressWindow(alertInfo, "fail");
      return;
    } else {
      for (const item of items) {
        const creators = item.getCreators();
        const newCreators = [];
        for (const creator of creators) {
          // if (`${creator.firstName} ${creator.lastName}`.trim() == oldName) {
          const firstName = creator.firstName;
          const lastName = creator.lastName;

          creator.firstName = lastName;
          creator.lastName = firstName;
          creator.fieldMode = creator.fieldMode;
          newCreators.push(creator);
        }
        item.setCreators(newCreators);
        rn++;
        await item.save();
      }
    }
    const whiteSpace = HelperExampleFactory.whiteSpace();
    const statusInfo = rn > 0 ? "success" : "fail";
    alertInfo = rn + whiteSpace + getString("itemAuSwapped");
    HelperExampleFactory.progressWindow(alertInfo, statusInfo);
  }

  // 更改作者名称大小写
  @example
  static async changAuthorCase(items: Zotero.Item[]) {
    let rn = 0; //计数替换条目个数
    let alertInfo: string;
    // var newFieldMode = 0; // 0: two-field, 1: one-field (with empty first name)
    //await Zotero.DB.executeTransaction(async function () {
    if (items.length == 0) {
      // 如果没有选中条目则提示，中止
      alertInfo = getString("zeroItem");
      HelperExampleFactory.progressWindow(alertInfo, "fail");
      return;
    } else {
      for (const item of items) {
        const creators = item.getCreators();
        const newCreators = [];
        for (const creator of creators) {
          creator.firstName = HelperExampleFactory.titleCase(
            creator.firstName!.trim(),
          );
          creator.lastName = HelperExampleFactory.titleCase(
            creator.lastName!.trim(),
          );
          creator.fieldMode = creator.fieldMode;
          newCreators.push(creator);
        }
        item.setCreators(newCreators);
        await item.save();
        rn++;
      }
    }
    const whiteSpace = HelperExampleFactory.whiteSpace();
    const statusInfo = rn > 0 ? "success" : "fail";
    alertInfo = `${rn} ${whiteSpace} ${getString("itemAuthorChanged")}`;
    HelperExampleFactory.progressWindow(alertInfo, statusInfo);
  }

  // 将单词转为首字母大写
  static titleCase(str: string) {
    const newStr = str.split(" ");
    for (let i = 0; i < newStr.length; i++) {
      newStr[i] =
        newStr[i].slice(0, 1).toUpperCase() + newStr[i].slice(1).toLowerCase();
    }
    return newStr.join(" ");
  }

  // 条目题目处理函数 条目查找替换
  @example
  static async itemTitleFindRep(
    oldTitle: string,
    newTitle: string,
    selectedItems: Zotero.Item[],
  ) {
    let alertInfo: string;
    // 如果新或老题目为空则提示
    if (oldTitle == "" || newTitle == "") {
      alertInfo = getString("titleEmpty");
      HelperExampleFactory.progressWindow(alertInfo, "fail");
    } else if (oldTitle == newTitle) {
      alertInfo = getString("findRepSame");
      HelperExampleFactory.progressWindow(alertInfo, "fail");
    } else {
      let n = 0;
      let itemOldTitle = ""; // 原题目
      let replaced_title = ""; // 新题目
      const items = KeyExampleFactory.getSelectedItems(selectedItems);
      if (items.length == 0) {
        // 如果没有选中条目则提示，中止
        alertInfo = getString("zeroItem");
        HelperExampleFactory.progressWindow(alertInfo, "fail");
        return;
      } else {
        for (const item of items) {
          itemOldTitle = (item.getField("title") as any).trim(); //原题目
          if (itemOldTitle.indexOf(oldTitle) != -1) {
            //如果包含原字符
            replaced_title = itemOldTitle.replace(oldTitle, newTitle);
            item.setField("title", replaced_title);
            await item.saveTx();
            n++;
          }
        }
      }
      const whiteSpace = HelperExampleFactory.whiteSpace();
      const statusInfo = n > 0 ? "success" : "fail";
      alertInfo = `${n} ${whiteSpace} ${getString("itemTitleFindRepSuc")}`;
      HelperExampleFactory.progressWindow(alertInfo, statusInfo);
    }
  }

  @example
  // 作者处理对话框{
  static async dialogAuProcess(items: Zotero.Item[], parentWindow?: Window) {
    const padding = "1px 1px 1px 1px";
    const margin = "1px 1px 1px 30px";
    const widthSmall = "60px";
    const widthMiddle = "90px";
    const widthLarge = "125px";
    const dialog = new ztoolkit.Dialog(5, 3)
      .addCell(
        0,
        0,
        {
          tag: "h4",
          styles: {
            height: "10px",
            margin: margin,
            // border: border,
            padding: padding,
          },
          properties: { innerHTML: getString("authorProcess") },
        },
        false,
      )
      .addCell(
        1,
        0,
        {
          tag: "p",
          styles: {
            width: "460px",
            padding: padding,
            margin: margin,
            // border: border,
          },
          properties: { innerHTML: getString("authorProcessName") },
        },
        false,
      )
      .addCell(
        2,
        0,
        {
          tag: "input",
          id: "dialog-input4",
          styles: {
            width: "300px",
            margin: "10px 1px 1px 70px",
            // border: border,
          },
        },
        false,
      )
      .addCell(
        3,
        0,
        {
          //作者加粗对话框
          tag: "button",
          namespace: "html",
          styles: {
            padding: padding,
            margin: "1px 1px 1px 40px",
            // border: border,
          },
          attributes: {
            type: "button",
          },
          listeners: [
            {
              type: "click",
              listener: (e: Event) => {
                const author = (
                  dialog.window.document.getElementById(
                    "dialog-input4",
                  ) as HTMLInputElement
                ).value;
                this.auProcess(author, "bold", items);
              },
            },
          ],
          children: [
            {
              tag: "div",
              styles: {
                width: widthSmall,
                padding: padding,
              },
              properties: {
                innerHTML: getString("boldLabel"),
              },
            },
          ],
        },
        false,
      )
      .addCell(
        3,
        1,
        {
          //作者加星对话框
          tag: "button",
          styles: {
            padding: padding,
            margin: margin,
          },
          namespace: "html",
          attributes: {
            type: "button",
          },
          listeners: [
            {
              type: "click",
              listener: (e: Event) => {
                const author = (
                  dialog.window.document.getElementById(
                    "dialog-input4",
                  ) as HTMLInputElement
                ).value;
                this.auProcess(author, "star", items);
              },
            },
          ],
          children: [
            {
              tag: "div",
              styles: {
                width: widthMiddle,
                padding: padding,
              },
              properties: {
                innerHTML: getString("starLabel"),
              },
            },
          ],
        },
        false,
      )
      .addCell(
        3,
        2,
        {
          //作者加粗加星对话框
          tag: "button",
          styles: {
            padding: padding,
            margin: margin,
            // border: border,
          },
          namespace: "html",
          attributes: {
            type: "button",
          },
          listeners: [
            {
              type: "click",
              listener: (e: Event) => {
                const author = (
                  dialog.window.document.getElementById(
                    "dialog-input4",
                  ) as HTMLInputElement
                ).value;
                this.auProcess(author, "boldStar", items);
              },
            },
          ],
          children: [
            {
              tag: "div",
              styles: {
                width: widthLarge,
                padding: padding,
              },
              properties: {
                innerHTML: getString("boldStarLabel"),
              },
            },
          ],
        },
        false,
      )
      .addCell(
        4,
        0,
        {
          //作者去粗
          tag: "button",
          styles: {
            padding: padding,
            margin: "1px 1px 1px 40px",
            // border: border,
          },
          namespace: "html",
          attributes: {
            type: "button",
          },
          listeners: [
            {
              type: "click",
              listener: (e: Event) => {
                // var author = (dialog.window.document.getElementById('dialog-input4') as HTMLInputElement).value;
                HelperExampleFactory.cleanBold(items);
              },
            },
          ],
          children: [
            {
              tag: "div",
              styles: {
                width: widthSmall,
                padding: padding,
                // margin: '20px 20px 20px 20px',
              },
              properties: {
                innerHTML: getString("cleanBoldLabel"),
              },
            },
          ],
        },
        false,
      )
      .addCell(
        4,
        1,
        {
          //作者去星
          tag: "button",
          styles: {
            padding: padding,
            margin: margin,
            // border: border,
          },
          namespace: "html",
          attributes: {
            type: "button",
          },
          listeners: [
            {
              type: "click",
              listener: (e: Event) => {
                // var author = (dialog.window.document.getElementById('dialog-input4') as HTMLInputElement).value;
                HelperExampleFactory.cleanStar(items);
              },
            },
          ],
          children: [
            {
              tag: "div",
              styles: {
                width: widthMiddle,
                padding: padding,
              },
              properties: {
                innerHTML: getString("cleanStarLabel"),
              },
            },
          ],
        },
        false,
      )
      .addCell(
        4,
        2,
        {
          //作者去粗去星对话框
          tag: "button",
          styles: {
            padding: padding,
            margin: margin,
            // border: border,
          },
          namespace: "html",
          attributes: {
            type: "button",
          },
          listeners: [
            {
              type: "click",
              listener: (e: Event) => {
                // var author = (dialog.window.document.getElementById('dialog-input4') as HTMLInputElement).value;
                HelperExampleFactory.cleanBoldAndStar(items);
              },
            },
          ],
          children: [
            {
              tag: "div",
              styles: {
                width: widthLarge,
                padding: padding,
              },
              properties: {
                innerHTML: getString("cleanBoldStarLabel"),
              },
            },
          ],
        },
        false,
      )
      // .addButton(getString('boldLabel'), "boldButton", {
      //   noClose: true,
      //   callback: (e) => {
      //     var text = (dialog.window.document.getElementById('dialog-input4') as HTMLInputElement).value;
      //     new ztoolkit.ProgressWindow(config.addonName)
      //       .createLine({
      //         text: text,
      //         type: "success",
      //         progress: 100,
      //       })
      //       .show();

      //   },
      // })
      // .setDialogData(dialogData)
    openDialogInWindow(dialog, getString("authorProcessDiaTitle"), {
        width: 500,
        height: 250,
        centerscreen: true,
        // fitContent: true,
      }, parentWindow);
  }

  @example
  // 条目题目查找替换
  static async dialogItemTitleProcess(items: Zotero.Item[], parentWindow?: Window) {
    const padding = "1px 1px 1px 1px";
    const dialog = new ztoolkit.Dialog(5, 2)
      .addCell(
        0,
        0,
        {
          tag: "h4",
          styles: {
            height: "10px",
            margin: "1px 1px 1px 30px",
            // border: border,
            padding: padding,
          },
          properties: { innerHTML: getString("itemTitleFindReplaceLabel") },
        },
        false,
      )
      .addCell(
        1,
        0,
        {
          tag: "p",
          styles: {
            width: "460px",
            padding: padding,
            margin: "1px 1px 1px 30px",
            // border: border,
          },
          properties: { innerHTML: getString("titleSearchReplaceLabel") },
        },
        false,
      )
      .addCell(
        2,
        0,
        {
          tag: "p",
          styles: {
            width: "100px",
            padding: padding,
            margin: "5px 1px 1px 30px",
            // border: border,
          },
          properties: { innerHTML: getString("titleSearLabel") },
        },
        false,
      )
      .addCell(
        2,
        1,
        {
          tag: "input",
          id: "item-title-search-input",
          styles: {
            width: "300px",
            margin: "10px 1px 1px 8px",
            // border: border,
          },
        },
        false,
      )
      .addCell(
        3,
        0,
        {
          tag: "p",
          styles: {
            width: "100px",
            padding: padding,
            margin: "5px 1px 1px 30px",
            // border: border,
          },
          properties: { innerHTML: getString("titleReplaceLabel") },
        },
        false,
      )
      .addCell(
        3,
        1,
        {
          tag: "input",
          id: "item-title-replace-input",
          styles: {
            width: "300px",
            margin: "10px 1px 1px 8px",
            // border: border,
          },
        },
        false,
      )
      .addCell(
        4,
        0,
        {
          tag: "button",
          styles: {
            padding: padding,
            margin: "1px 1px 1px 200px",
            // border: border,
          },
          namespace: "html",
          attributes: {
            type: "button",
          },
          listeners: [
            {
              type: "click",
              listener: (e: Event) => {
                const searchText = (
                  dialog.window.document.getElementById(
                    "item-title-search-input",
                  ) as HTMLInputElement
                ).value;
                const repText = (
                  dialog.window.document.getElementById(
                    "item-title-replace-input",
                  ) as HTMLInputElement
                ).value;
                this.itemTitleFindRep(searchText, repText, items);
              },
            },
          ],
          children: [
            {
              tag: "div",
              styles: {
                width: "100px",
                padding: padding,
              },
              properties: {
                innerHTML: getString("titleReplaceButton"),
              },
            },
          ],
        },
        false,
      )
    openDialogInWindow(dialog, getString("titleSearchReplaceWin"), {
        width: 510,
        height: 250,
        centerscreen: true,
        // fitContent: true,
      }, parentWindow);
  }

  @example
  // 更改期刊题目对话框
  static async dialogChPubTitle(items: Zotero.Item[], parentWindow?: Window) {
    const padding = "1px 1px 1px 1px";
    const dialog = new ztoolkit.Dialog(7, 1)
      .addCell(
        0,
        0,
        {
          tag: "h4",
          styles: {
            height: "10px",
            margin: "1px 1px 1px 30px",
            // border: border,
            padding: padding,
          },
          properties: { innerHTML: getString("change-pub-title") },
        },
        false,
      )
      .addCell(
        1,
        0,
        {
          tag: "p",
          styles: {
            width: "460px",
            padding: padding,
            margin: "1px 1px 1px 30px",
            // border: border,
          },
          properties: { innerHTML: getString("change-pub-title-desc") },
        },
        false,
      )
      .addCell(
        2,
        0,
        {
          tag: "p",
          styles: {
            width: "400px",
            padding: padding,
            margin: "15px 1px 1px 80px",
            // border: border,
          },
          properties: { innerHTML: getString("old-pub-title") },
        },
        false,
      )
      .addCell(
        3,
        0,
        {
          tag: "input",
          id: "change-pub-title-old",
          styles: {
            width: "300px",
            margin: "10px 1px 1px 80px",
            // border: border,
          },
        },
        false,
      )
      .addCell(
        4,
        0,
        {
          tag: "p",
          styles: {
            width: "400px",
            padding: padding,
            margin: "10px 1px 1px 80px",
            // border: border,
          },
          properties: { innerHTML: getString("new-pub-title") },
        },
        false,
      )
      .addCell(
        5,
        0,
        {
          tag: "input",
          id: "change-pub-title-new",
          styles: {
            width: "300px",
            margin: "10px 1px 1px 80px",
            // border: border,
          },
        },
        false,
      )
      .addCell(
        6,
        0,
        {
          tag: "button",
          styles: {
            padding: padding,
            margin: "15px 1px 1px 150px",
            // border: border,
          },
          namespace: "html",
          attributes: {
            type: "button",
          },
          listeners: [
            {
              type: "click",
              listener: (e: Event) => {
                const searchText = (
                  dialog.window.document.getElementById(
                    "change-pub-title-old",
                  ) as HTMLInputElement
                ).value;
                const repText = (
                  dialog.window.document.getElementById(
                    "change-pub-title-new",
                  ) as HTMLInputElement
                ).value;
                this.chPubTitle(searchText, repText, items);
              },
            },
          ],
          children: [
            {
              tag: "div",
              styles: {
                width: "150px",
                padding: padding,
              },
              properties: {
                innerHTML: getString("change-title-bn"),
              },
            },
          ],
        },
        false,
      )
    openDialogInWindow(dialog, getString("change-pub-title"), {
        width: 510,
        height: 300,
        centerscreen: true,
        // fitContent: true,
      }, parentWindow);
  }

  @example
  // 作者处理对话框：加粗、加星、去粗、去星
  static async dialogAuBoldStar() {
    const dialogData: { [key: string | number]: any } = {
      inputValue: "test",
      checkboxValue: true,
    };
    const dialog = new ztoolkit.Dialog(5, 2)
      .addCell(0, 0, {
        tag: "h1",
        properties: { innerHTML: "Helper Examples" },
      })
      .addCell(1, 0, {
        tag: "h2",
        properties: { innerHTML: "Dialog Data Binding" },
      })
      .addCell(2, 0, {
        tag: "p",
        properties: {
          innerHTML:
            "Elements with attribute 'data-bind' are binded to the prop under 'dialogData' with the same name.",
        },
        styles: {
          width: "200px",
        },
      })
      .addCell(3, 0, {
        tag: "label",
        namespace: "html",
        attributes: {
          for: "dialog-checkbox",
        },
        properties: { innerHTML: "bind:checkbox" },
      })
      .addCell(
        3,
        1,
        {
          tag: "input",
          namespace: "html",
          id: "dialog-checkbox",
          attributes: {
            "data-bind": "checkboxValue",
            "data-prop": "checked",
            type: "checkbox",
          },
          properties: { label: "Cell 1,0" },
        },
        false,
      )
      .addCell(4, 0, {
        tag: "label",
        namespace: "html",
        attributes: {
          for: "dialog-input",
        },
        properties: { innerHTML: "bind:input" },
      })
      .addCell(
        4,
        1,
        {
          tag: "input",
          id: "dialog-input4",
          // attributes: {
          //   "data-bind": "inputValue",
          //   "data-prop": "value",
          //   type: "text",
          // },
        },
        false,
      )
      .addButton("Replace", "replace", {
        noClose: true,
        callback: (e) => {
          const text = (
            dialog.window.document.getElementById(
              "dialog-input4",
            ) as HTMLInputElement
          ).value;
          new ztoolkit.ProgressWindow(config.addonName)
            .createLine({
              text: text,
              type: "success",
              progress: 100,
            })
            .show();

          // ztoolkit.getGlobal("alert")(
          //   text
          // );
        },
      })
      .addButton("Close", "confirm", {
        noClose: false,
        callback: (e) => {
          ztoolkit.getGlobal("alert")(
            `Close dialog with ${dialogData._lastButtonId}.\nCheckbox: ${dialogData.checkboxValue}\nInput: ${dialogData.inputValue}.`,
          );
        },
      })
      // .addButton("Close", "confirm")
      // .addButton("Cancel", "cancel")
      // .addButton("Help", "help", {
      //   noClose: true,
      //   callback: (e) => {
      //     dialogHelper.window?.alert(
      //       "Help Clicked! Dialog will not be closed."
      //     );
      //   },
      // })
      .setDialogData(dialogData)
      .open("Dialog Example", {
        // width: 200,
        // height: 100,
        centerscreen: true,
        fitContent: true,
      });
    // await dialogData.unloadLock.promise;
    // ztoolkit.getGlobal("alert")(
    //   `Close dialog with ${dialogData._lastButtonId}.\nCheckbox: ${dialogData.checkboxValue}\nInput: ${dialogData.inputValue}.`
    // );
    // ztoolkit.log(dialogData);
  }

  /*

    @example
    static async filePickerExample() {
      const path = await new ztoolkit.FilePicker(
        "Import File",
        "open",
        [
          ["PNG File(*.png)", "*.png"],
          ["Any", "*.*"],
        ],
        "image.png"
      ).open();
      ztoolkit.getGlobal("alert")(`Selected ${path}`);
    }
  */
  //进度条
  @example
  static progressWindow(info: string, status: string, parentWindow?: Window) {
    new ztoolkit.ProgressWindow(
      config.addonName,
      { window: parentWindow, closeOnClick: true },
    )
      .createLine({
        text: info,
        type: status,
        progress: 100,
      })
      .show();
  }

  @example
  static progressWindowExample() {
    new ztoolkit.ProgressWindow(config.addonName)
      .createLine({
        text: "ProgressWindow Example!",
        type: "success",
        progress: 100,
      })
      .show();
  }
  /*
    @example
    static vtableExample() {
      ztoolkit.getGlobal("alert")("See src/modules/preferenceScript.ts");
    }
    */
}

/*
function replaceBoldStar(firstName: string | undefined) {
  throw new Error("Function not implemented.");
}
*/
