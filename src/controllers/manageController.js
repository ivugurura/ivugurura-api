import { convert } from "html-to-text";
import { Category, Topic, Message, Sequelize, EntityDisplay } from "../models";
import {
  QueryHelper,
  serverResponse,
  sendEmail,
  authenticatedUser,
  mailFormatter,
  getPaginator,
  axiosYouTube,
  truncateString,
  getLang,
  getYtbChannelId,
} from "../helpers";
import langService from "../services/db/langService";

const categoryDb = new QueryHelper(Category);
const topicDb = new QueryHelper(Topic);
const messageDb = new QueryHelper(Message);
const tbEntityDisplay = new QueryHelper(EntityDisplay);
const { Op } = Sequelize;

/** Quick search shows a handful; the topics page lists the rest. */
const SEARCH_LIMIT = { topics: 6, categories: 5 };

/**
 * @param {*} req Express request
 * @param {*} res Express response
 */
export const searchInfo = async (req, res) => {
  const { languageId } = req.body;
  const { searchKey } = req.query;
  const key = typeof searchKey === "string" ? searchKey.trim() : "";
  // Too short to be useful, and "" would match everything.
  if (key.length < 2) {
    return serverResponse(res, 200, "Success", { topics: [], categories: [] });
  }
  // Escape LIKE wildcards so "%" and "_" match literally.
  const escaped = key.replace(/[\\%_]/g, "\\$&");
  const condition = {
    [Op.iLike]: `%${escaped}%`,
  };
  const topicConditions = {
    languageId,
    isPublished: true,
    title: condition,
  };
  const categoryConditions = {
    categoryId: { [Op.not]: null },
    languageId,
    name: condition,
  };
  const [topics, categories] = await Promise.all([
    topicDb.findAll(
      topicConditions,
      null,
      [["updatedAt", "DESC"]],
      [
        "id",
        "title",
        "slug",
        "description",
        "content",
        "coverImage",
        "updatedAt",
      ],
      0,
      SEARCH_LIMIT.topics,
    ),
    categoryDb.findAll(
      categoryConditions,
      null,
      [["name", "ASC"]],
      ["id", "name", "slug"],
      0,
      SEARCH_LIMIT.categories,
    ),
  ]);
  const searched = {
    topics: topics
      .map(x => x.get({ plain: true }))
      .map(topic => ({
        ...topic,
        content: truncateString(convert(topic.content), 130),
      })),
    categories,
  };
  return serverResponse(res, 200, "Success", searched);
};
export const sendContactUs = async (req, res) => {
  const { names, email, message } = req.body;

  const subject = `${names} contacted us from ${process.env.APP_NAME}`;
  const emailContent = mailFormatter(names, email, message);

  sendEmail(subject, emailContent, process.env.CONTACT_EMAIL);

  return serverResponse(res, 200, "Message sent");
};
export const getAllMessages = async (req, res) => {
  const user = await authenticatedUser(req);
  const { listenerId } = req.query;
  let conditions = null;
  if (listenerId && listenerId !== "all") {
    conditions = {
      [Op.or]: {
        senderId: listenerId,
        receiverId: listenerId,
        fromAdmin: true,
      },
    };
  } else if (user && listenerId === "all") {
    conditions = null;
  } else {
    conditions = { fromAdmin: true };
  }
  const messages = await messageDb.findAll(conditions);

  return serverResponse(res, 200, "Success", messages);
};
export const getListenerMessages = async (req, res) => {
  const { listenerId } = req.params;
  const messages = await messageDb.findAll({
    senderId: listenerId,
    receiverId: listenerId,
  });
  return serverResponse(res, 200, "Success", messages);
};
export const getChatUsers = async (req, res) => {
  const attributes = ["senderId", "senderName"];
  const group = ["senderId", "senderName"];
  const { offset, limit } = getPaginator(req.query);
  const users = await messageDb.findAll(
    null,
    null,
    null,
    attributes,
    offset,
    limit,
    group,
  );

  return serverResponse(res, 200, "Success", users);
};

export const getYoutubeVideos = async (req, res) => {
  const { searchKey, pageSize, pageToken } = req.query;
  const lang = getLang(req);
  axiosYouTube
    .get("/search", {
      params: {
        q: searchKey,
        type: "video",
        channelId: getYtbChannelId(lang),
        maxResults: pageSize || 5,
        order: "date",
        pageToken,
      },
    })
    .then(({ data }) => {
      return serverResponse(res, 200, "Success", data);
    })
    .catch(error => {
      // don't throw an error get
      console.log({ error: error.response.data });

      return serverResponse(res, 200, "Success", {
        items: [],
        nextPageToken: "",
        prevPageToken: "",
        pageInfo: {
          totalResults: 0,
          resultsPerPage: 0,
        },
      });
    });
};
export const addToEntityDisplay = async (req, res) => {
  const entityBody = { ...req.body, entityId: req.params.id };
  const entityOptions = { entityId: req.params.id, type: req.body.type };
  const exist = await tbEntityDisplay.findOne(entityOptions);
  if (exist) {
    await tbEntityDisplay.delete(entityOptions);
  } else {
    await tbEntityDisplay.create(entityBody);
  }
  return serverResponse(res, 201, "Success");
};
export const deleteFromEntityDisplay = async (req, res) => {
  const { entityId } = req.params;
  const { type } = req.body;
  await tbEntityDisplay.delete({ entityId, type });
  return serverResponse(res, 200, "Removed");
};
export const getLanguages = async (req, res) => {
  const languages = await langService.fetchLanguages();
  return serverResponse(res, 200, "Success", languages);
};
